CREATE OR REPLACE FUNCTION private.accept_student_invitation_impl(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
  v_pending_count integer;
begin
  if v_user_id is null then
    raise exception 'Sign in before accepting an invitation' using errcode = '28000';
  end if;

  select
    lower(u.email),
    coalesce(nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), nullif(trim(p.display_name), ''), ''),
    nullif(trim(u.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'parent_contact'), '')
  into v_email, v_display_name, v_phone, v_parent_contact
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where u.id = v_user_id and u.email_confirmed_at is not null;

  if v_email is null then
    raise exception 'Confirm your email address before accepting' using errcode = '42501';
  end if;

  if p_token is null then
    -- Recovery path for email-confirmation callbacks that lose the invitation
    -- query parameter. It is restricted to the signed-in, verified account.
    perform pg_advisory_xact_lock(hashtextextended(v_email, 0));

    select count(*)::integer
      into v_pending_count
    from private.studio_invitations i
    where lower(i.invited_email) = v_email
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now();

    if v_pending_count = 0 then
      raise exception 'No active invitation exists for this confirmed email' using errcode = 'P0002';
    elsif v_pending_count > 1 then
      raise exception 'Multiple active invitations exist; open the original invitation email' using errcode = 'P0001';
    end if;

    select *
      into v_invite
    from private.studio_invitations i
    where lower(i.invited_email) = v_email
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now()
    order by i.created_at desc
    limit 1
    for update;
  else
    if p_token !~ '^[a-f0-9]{64}$' then
      raise exception 'Invalid or expired invitation' using errcode = '22023';
    end if;

    select *
      into v_invite
    from private.studio_invitations i
    where i.token_hash = extensions.digest(p_token, 'sha256')
    for update;
  end if;

  if not found or v_invite.accepted_at is not null or v_invite.revoked_at is not null
     or v_invite.expires_at <= now() or lower(v_invite.invited_email) <> v_email then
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
$function$;

CREATE OR REPLACE FUNCTION public.get_my_pending_student_invitation_details()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_count integer;
  v_details jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in before looking up a student invitation' USING errcode = '28000';
  END IF;

  SELECT lower(u.email)
    INTO v_email
  FROM auth.users u
  WHERE u.id = v_user_id
    AND u.email_confirmed_at IS NOT NULL;

  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Confirm your email address before looking up a student invitation' USING errcode = '42501';
  END IF;

  SELECT count(*)::integer
    INTO v_count
  FROM private.studio_invitations i
  WHERE lower(i.invited_email) = v_email
    AND i.accepted_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > now();

  IF v_count = 0 THEN
    RETURN NULL;
  ELSIF v_count > 1 THEN
    RETURN jsonb_build_object('multiple_pending_invitations', true);
  END IF;

  SELECT jsonb_build_object(
    'studio_name', s.name,
    'subjects', coalesce(i.subjects, '{}'::text[]),
    'lesson_duration_minutes', i.lesson_duration_minutes,
    'invited_email', i.invited_email,
    'account_status', 'confirmed'
  )
  INTO v_details
  FROM private.studio_invitations i
  JOIN public.studios s ON s.id = i.studio_id
  WHERE lower(i.invited_email) = v_email
    AND i.accepted_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > now()
  ORDER BY i.created_at DESC
  LIMIT 1;

  RETURN v_details;
END;
$function$;

CREATE OR REPLACE FUNCTION public.accept_my_student_invitation()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT private.accept_student_invitation_impl(NULL);
$function$;

REVOKE ALL ON FUNCTION public.get_my_pending_student_invitation_details() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pending_student_invitation_details() TO authenticated;

REVOKE ALL ON FUNCTION public.accept_my_student_invitation() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_my_student_invitation() TO authenticated;
