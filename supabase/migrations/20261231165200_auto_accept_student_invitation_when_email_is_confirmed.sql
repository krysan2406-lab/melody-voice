
CREATE OR REPLACE FUNCTION private.accept_pending_student_invitation_for_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_email text;
  v_display_name text;
  v_phone text;
  v_parent_contact text;
  v_invite private.studio_invitations%rowtype;
  v_pending_count integer;
  v_member_id uuid;
  v_member_role text;
  v_member_status text;
  v_profile_id uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('status', 'missing_user');
  END IF;

  SELECT
    lower(u.email),
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(p.display_name), ''),
      ''
    ),
    nullif(trim(u.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'parent_contact'), '')
  INTO v_email, v_display_name, v_phone, v_parent_contact
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.user_id = u.id
  WHERE u.id = p_user_id
    AND u.email_confirmed_at IS NOT NULL;

  IF v_email IS NULL THEN
    RETURN jsonb_build_object('status', 'email_not_confirmed');
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_email, 20261231)
  );

  SELECT count(*)::integer
    INTO v_pending_count
  FROM private.studio_invitations i
  WHERE lower(i.invited_email) = v_email
    AND i.accepted_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > now();

  IF v_pending_count = 0 THEN
    RETURN jsonb_build_object('status', 'no_pending_invitation');
  ELSIF v_pending_count > 1 THEN
    RETURN jsonb_build_object('status', 'multiple_pending_invitations');
  END IF;

  SELECT *
    INTO v_invite
  FROM private.studio_invitations i
  WHERE lower(i.invited_email) = v_email
    AND i.accepted_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > now()
  ORDER BY i.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'no_pending_invitation');
  END IF;

  INSERT INTO public.studio_members (studio_id, user_id, role, status, invited_by)
  VALUES (v_invite.studio_id, p_user_id, 'student', 'active', v_invite.invited_by)
  ON CONFLICT (studio_id, user_id) DO NOTHING;

  SELECT id, role, status
    INTO v_member_id, v_member_role, v_member_status
  FROM public.studio_members
  WHERE studio_id = v_invite.studio_id
    AND user_id = p_user_id;

  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Could not create student membership';
  END IF;

  IF v_member_role <> 'student' OR v_member_status <> 'active' THEN
    RAISE EXCEPTION 'An incompatible membership already exists';
  END IF;

  INSERT INTO public.student_profiles (
    studio_id,
    studio_member_id,
    preferred_name,
    email,
    phone,
    parent_contact,
    subjects,
    default_lesson_duration_minutes
  )
  VALUES (
    v_invite.studio_id,
    v_member_id,
    v_display_name,
    v_email,
    v_phone,
    v_parent_contact,
    coalesce(v_invite.subjects, '{}'::text[]),
    v_invite.lesson_duration_minutes
  )
  ON CONFLICT (studio_member_id) DO UPDATE
  SET preferred_name = CASE
        WHEN excluded.preferred_name <> '' THEN excluded.preferred_name
        ELSE public.student_profiles.preferred_name
      END,
      email = excluded.email,
      phone = coalesce(excluded.phone, public.student_profiles.phone),
      parent_contact = coalesce(excluded.parent_contact, public.student_profiles.parent_contact),
      subjects = CASE
        WHEN cardinality(excluded.subjects) > 0 THEN excluded.subjects
        ELSE public.student_profiles.subjects
      END,
      default_lesson_duration_minutes = coalesce(
        excluded.default_lesson_duration_minutes,
        public.student_profiles.default_lesson_duration_minutes
      )
  RETURNING id INTO v_profile_id;

  UPDATE private.studio_invitations
  SET accepted_at = now(),
      accepted_by = p_user_id
  WHERE id = v_invite.id
    AND accepted_at IS NULL
    AND revoked_at IS NULL;

  RETURN jsonb_build_object(
    'status', 'accepted',
    'studio_id', v_invite.studio_id,
    'membership_id', v_member_id,
    'student_profile_id', v_profile_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION private.accept_pending_student_invitation_for_user(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.auto_accept_student_invitation_after_email_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL THEN
    BEGIN
      v_result := private.accept_pending_student_invitation_for_user(NEW.id);
      RAISE LOG 'Student invitation confirmation hook completed with status=% for user_id=%',
        coalesce(v_result ->> 'status', 'unknown'),
        NEW.id;
    EXCEPTION WHEN OTHERS THEN
      -- Never block email confirmation when invitation provisioning needs recovery.
      RAISE WARNING 'Student invitation auto-accept failed for user_id=% (SQLSTATE=%)',
        NEW.id, SQLSTATE;
    END;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.auto_accept_student_invitation_after_email_confirmation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS auth_user_confirmation_auto_accept_student_invitation ON auth.users;
CREATE TRIGGER auth_user_confirmation_auto_accept_student_invitation
AFTER UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW
WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL)
EXECUTE FUNCTION private.auto_accept_student_invitation_after_email_confirmation();

CREATE OR REPLACE FUNCTION private.get_my_pending_student_invitation_details_impl()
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
    IF EXISTS (
      SELECT 1
      FROM public.studio_members sm
      JOIN public.student_profiles sp
        ON sp.studio_member_id = sm.id
       AND sp.studio_id = sm.studio_id
      WHERE sm.user_id = v_user_id
        AND sm.role = 'student'
        AND sm.status = 'active'
        AND lower(sp.email) = v_email
    ) THEN
      RETURN jsonb_build_object('already_accepted', true);
    END IF;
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
