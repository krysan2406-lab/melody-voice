-- Persist the teacher-assigned lesson subjects and default duration from invitation
-- through student account activation. Keep purchased lesson packages separate.

alter table public.student_profiles
  add column if not exists default_lesson_duration_minutes integer;

alter table public.student_profiles
  drop constraint if exists student_profiles_default_lesson_duration_check;

alter table public.student_profiles
  add constraint student_profiles_default_lesson_duration_check
  check (
    default_lesson_duration_minutes is null
    or default_lesson_duration_minutes in (30, 45, 60)
  );

alter table private.studio_invitations
  add column if not exists lesson_duration_minutes integer;

alter table private.studio_invitations
  drop constraint if exists studio_invitations_lesson_duration_check;

alter table private.studio_invitations
  add constraint studio_invitations_lesson_duration_check
  check (
    lesson_duration_minutes is null
    or lesson_duration_minutes in (30, 45, 60)
  );

comment on column public.student_profiles.default_lesson_duration_minutes is
  'Teacher-assigned default lesson duration for this student; actual lesson packages remain separate.';
comment on column private.studio_invitations.lesson_duration_minutes is
  'Lesson duration selected by the teacher for the invited student.';

create or replace function public.create_student_invitation(
  p_studio_id uuid,
  p_invited_email text,
  p_token text,
  p_invited_by uuid,
  p_expires_at timestamptz,
  p_subjects text[],
  p_lesson_duration_minutes integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_invited_email));
  v_id uuid;
  v_recent_count integer;
  v_enabled_subjects text[];
begin
  if p_studio_id is null or p_invited_by is null then
    raise exception 'Invalid invitation request' using errcode = '22023';
  end if;

  if v_email is null or char_length(v_email) not between 3 and 320
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Invalid email address' using errcode = '22023';
  end if;

  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid invitation token' using errcode = '22023';
  end if;

  if p_expires_at <= now() or p_expires_at > now() + interval '7 days' then
    raise exception 'Invalid invitation expiry' using errcode = '22023';
  end if;

  if p_subjects is null or not (
    p_subjects = '{}'::text[]
    or p_subjects = array['voice']::text[]
    or p_subjects = array['piano']::text[]
    or p_subjects = array['voice', 'piano']::text[]
  ) then
    raise exception 'Choose Vokal, Piano or both subjects' using errcode = '22023';
  end if;

  if p_lesson_duration_minutes is null
     or p_lesson_duration_minutes not in (30, 45, 60) then
    raise exception 'Choose a lesson duration of 30, 45 or 60 minutes' using errcode = '22023';
  end if;

  if not private.is_studio_staff_for_user(p_studio_id, p_invited_by) then
    raise exception 'Not authorized to invite students' using errcode = '42501';
  end if;

  select teaching_subjects
    into v_enabled_subjects
  from public.studios
  where id = p_studio_id;

  if not found then
    raise exception 'Studio not found' using errcode = 'P0002';
  end if;

  if cardinality(p_subjects) > 0 and not (p_subjects <@ v_enabled_subjects) then
    raise exception 'Selected subjects are not enabled for this studio' using errcode = '22023';
  end if;

  select count(*) into v_recent_count
  from private.studio_invitations
  where invited_by = p_invited_by
    and created_at > now() - interval '1 hour';

  if v_recent_count >= 10 then
    raise exception 'Invitation rate limit reached' using errcode = 'P0001';
  end if;

  update private.studio_invitations
  set revoked_at = now()
  where studio_id = p_studio_id
    and invited_email = v_email
    and accepted_at is null
    and revoked_at is null;

  insert into private.studio_invitations
    (studio_id, invited_email, role, token_hash, invited_by, expires_at, subjects, lesson_duration_minutes)
  values
    (p_studio_id, v_email, 'student', extensions.digest(p_token, 'sha256'),
     p_invited_by, p_expires_at, p_subjects, p_lesson_duration_minutes)
  returning id into v_id;

  return v_id;
end;
$$;

-- Backward-compatible overloads for any older trusted server caller.
create or replace function public.create_student_invitation(
  p_studio_id uuid,
  p_invited_email text,
  p_token text,
  p_invited_by uuid,
  p_expires_at timestamptz,
  p_subjects text[]
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.create_student_invitation(
    p_studio_id, p_invited_email, p_token, p_invited_by, p_expires_at,
    p_subjects, 45
  );
$$;

create or replace function public.create_student_invitation(
  p_studio_id uuid,
  p_invited_email text,
  p_token text,
  p_invited_by uuid,
  p_expires_at timestamptz
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.create_student_invitation(
    p_studio_id, p_invited_email, p_token, p_invited_by, p_expires_at,
    '{}'::text[], 45
  );
$$;

revoke all on function public.create_student_invitation(uuid, text, text, uuid, timestamptz, text[], integer)
  from public, anon, authenticated;
grant execute on function public.create_student_invitation(uuid, text, text, uuid, timestamptz, text[], integer)
  to service_role;

revoke all on function public.create_student_invitation(uuid, text, text, uuid, timestamptz, text[])
  from public, anon, authenticated;
grant execute on function public.create_student_invitation(uuid, text, text, uuid, timestamptz, text[])
  to service_role;

revoke all on function public.create_student_invitation(uuid, text, text, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.create_student_invitation(uuid, text, text, uuid, timestamptz)
  to service_role;

-- The token is a 256-bit, single-use invitation credential. This function exposes
-- only the teaching details needed to render the invitation page, never the email
-- address, invitation id, or any student/studio records beyond the studio name.
create or replace function public.get_student_invitation_details(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_subjects text[];
  v_duration integer;
  v_studio_name text;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    return null;
  end if;

  select i.subjects, i.lesson_duration_minutes, s.name
    into v_subjects, v_duration, v_studio_name
  from private.studio_invitations i
  join public.studios s on s.id = i.studio_id
  where i.token_hash = extensions.digest(p_token, 'sha256')
    and i.accepted_at is null
    and i.revoked_at is null
    and i.expires_at > now();

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'studio_name', v_studio_name,
    'subjects', coalesce(v_subjects, '{}'::text[]),
    'lesson_duration_minutes', v_duration
  );
end;
$$;

revoke all on function public.get_student_invitation_details(text) from public, anon, authenticated;
grant execute on function public.get_student_invitation_details(text) to anon, authenticated;

-- On acceptance, copy the teacher's invitation choices and the student's own
-- registration details into the student profile in the same transaction.
create or replace function private.accept_student_invitation_impl(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_display_name text;
  v_phone text;
  v_parent_contact text;
  v_invite private.studio_invitations%rowtype;
  v_member_id uuid;
  v_member_role text;
  v_member_status text;
  v_profile_id uuid;
begin
  if v_user_id is null then
    raise exception 'Sign in before accepting an invitation' using errcode = '28000';
  end if;

  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid or expired invitation' using errcode = '22023';
  end if;

  select
    lower(u.email),
    coalesce(nullif(trim(p.display_name), ''), nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), ''),
    nullif(trim(u.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'parent_contact'), '')
  into v_email, v_display_name, v_phone, v_parent_contact
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where u.id = v_user_id and u.email_confirmed_at is not null;

  if v_email is null then
    raise exception 'Confirm your email address before accepting' using errcode = '42501';
  end if;

  select * into v_invite
  from private.studio_invitations i
  where i.token_hash = extensions.digest(p_token, 'sha256')
  for update;

  if not found or v_invite.accepted_at is not null or v_invite.revoked_at is not null
     or v_invite.expires_at <= now() or v_invite.invited_email <> v_email then
    raise exception 'Invalid or expired invitation' using errcode = '22023';
  end if;

  insert into public.studio_members (studio_id, user_id, role, status, invited_by)
  values (v_invite.studio_id, v_user_id, 'student', 'active', v_invite.invited_by)
  on conflict (studio_id, user_id) do nothing;

  select id, role, status
    into v_member_id, v_member_role, v_member_status
  from public.studio_members
  where studio_id = v_invite.studio_id and user_id = v_user_id;

  if v_member_id is null then
    raise exception 'Could not create studio membership' using errcode = '23503';
  end if;

  if v_member_role <> 'student' or v_member_status <> 'active' then
    raise exception 'An incompatible membership already exists' using errcode = '23505';
  end if;

  insert into public.student_profiles (
    studio_id, studio_member_id, preferred_name, email, phone, parent_contact,
    subjects, default_lesson_duration_minutes
  )
  values (
    v_invite.studio_id, v_member_id, v_display_name, v_email, v_phone, v_parent_contact,
    coalesce(v_invite.subjects, '{}'::text[]), v_invite.lesson_duration_minutes
  )
  on conflict (studio_member_id) do update
  set preferred_name = case
        when excluded.preferred_name <> '' then excluded.preferred_name
        else public.student_profiles.preferred_name
      end,
      email = excluded.email,
      phone = coalesce(excluded.phone, public.student_profiles.phone),
      parent_contact = coalesce(excluded.parent_contact, public.student_profiles.parent_contact),
      subjects = case
        when cardinality(excluded.subjects) > 0 then excluded.subjects
        else public.student_profiles.subjects
      end,
      default_lesson_duration_minutes = coalesce(
        excluded.default_lesson_duration_minutes,
        public.student_profiles.default_lesson_duration_minutes
      )
  returning id into v_profile_id;

  update private.studio_invitations
  set accepted_at = now(), accepted_by = v_user_id
  where id = v_invite.id;

  return jsonb_build_object(
    'studio_id', v_invite.studio_id,
    'membership_id', v_member_id,
    'student_profile_id', v_profile_id,
    'subjects', coalesce(v_invite.subjects, '{}'::text[]),
    'lesson_duration_minutes', v_invite.lesson_duration_minutes,
    'role', 'student'
  );
end;
$$;

revoke all on function private.accept_student_invitation_impl(text) from public, anon;
grant execute on function private.accept_student_invitation_impl(text) to authenticated;

create or replace function public.accept_student_invitation(p_token text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.accept_student_invitation_impl(p_token);
$$;

revoke all on function public.accept_student_invitation(text) from public, anon;
grant execute on function public.accept_student_invitation(text) to authenticated;
