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

REVOKE ALL ON FUNCTION private.get_my_pending_student_invitation_details_impl() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.get_my_pending_student_invitation_details_impl() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_pending_student_invitation_details()
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.get_my_pending_student_invitation_details_impl();
$function$;

CREATE OR REPLACE FUNCTION public.accept_my_student_invitation()
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.accept_student_invitation_impl(NULL);
$function$;

REVOKE ALL ON FUNCTION public.get_my_pending_student_invitation_details() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pending_student_invitation_details() TO authenticated;

REVOKE ALL ON FUNCTION public.accept_my_student_invitation() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_my_student_invitation() TO authenticated;
