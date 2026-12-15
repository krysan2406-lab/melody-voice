-- Persist the subjects a teacher assigns to a student during invitation.
-- Existing profiles are backfilled only when lesson/package history provides evidence.

alter table public.student_profiles
  add column if not exists subjects text[] not null default '{}'::text[];

alter table private.studio_invitations
  add column if not exists subjects text[] not null default '{}'::text[];

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'student_profiles_subjects_valid'
      and conrelid = 'public.student_profiles'::regclass
  ) then
    alter table public.student_profiles
      add constraint student_profiles_subjects_valid
      check (
        subjects = '{}'::text[]
        or subjects = array['voice']::text[]
        or subjects = array['piano']::text[]
        or subjects = array['voice', 'piano']::text[]
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'studio_invitations_subjects_valid'
      and conrelid = 'private.studio_invitations'::regclass
  ) then
    alter table private.studio_invitations
      add constraint studio_invitations_subjects_valid
      check (
        subjects = '{}'::text[]
        or subjects = array['voice']::text[]
        or subjects = array['piano']::text[]
        or subjects = array['voice', 'piano']::text[]
      );
  end if;
end
$$;

update public.student_profiles sp
set subjects = history.subjects
from (
  select student_profile_id,
         array_agg(subject order by case subject when 'voice' then 1 when 'piano' then 2 else 3 end) as subjects
  from (
    select student_profile_id, subject
    from public.lesson_packages
    union
    select student_profile_id, subject
    from public.lessons
  ) evidence
  group by student_profile_id
) history
where sp.id = history.student_profile_id
  and cardinality(sp.subjects) = 0;

create or replace function public.create_student_invitation(
  p_studio_id uuid,
  p_invited_email text,
  p_token text,
  p_invited_by uuid,
  p_expires_at timestamptz,
  p_subjects text[]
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
    (studio_id, invited_email, role, token_hash, invited_by, expires_at, subjects)
  values
    (p_studio_id, v_email, 'student', extensions.digest(p_token, 'sha256'), p_invited_by, p_expires_at, p_subjects)
  returning id into v_id;

  return v_id;
end;
$$;

-- Keep the previous signature temporarily compatible with older clients.
-- Legacy invitations have no subject metadata and remain visibly unclassified.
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
    p_studio_id, p_invited_email, p_token, p_invited_by, p_expires_at, '{}'::text[]
  );
$$;

revoke all on function public.create_student_invitation(uuid, text, text, uuid, timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.create_student_invitation(uuid, text, text, uuid, timestamptz, text[]) to service_role;
revoke all on function public.create_student_invitation(uuid, text, text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.create_student_invitation(uuid, text, text, uuid, timestamptz) to service_role;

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

  select lower(u.email), coalesce(nullif(trim(p.display_name), ''), '')
    into v_email, v_display_name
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

  insert into public.student_profiles
    (studio_id, studio_member_id, preferred_name, email, subjects)
  values
    (v_invite.studio_id, v_member_id, v_display_name, v_email, coalesce(v_invite.subjects, '{}'::text[]))
  on conflict (studio_member_id) do update
  set email = excluded.email,
      subjects = case
        when cardinality(excluded.subjects) > 0 then excluded.subjects
        else public.student_profiles.subjects
      end
  returning id into v_profile_id;

  update private.studio_invitations
  set accepted_at = now(), accepted_by = v_user_id
  where id = v_invite.id;

  return jsonb_build_object(
    'studio_id', v_invite.studio_id,
    'membership_id', v_member_id,
    'student_profile_id', v_profile_id,
    'role', 'student'
  );
end;
$$;

revoke all on function private.accept_student_invitation_impl(text) from public, anon;
grant execute on function private.accept_student_invitation_impl(text) to authenticated;

comment on column public.student_profiles.subjects is
  'Subjects the student is registered for: voice, piano, or both. Empty means not registered.';
comment on column private.studio_invitations.subjects is
  'Subjects selected by the teacher for this student when sending the invitation.';
