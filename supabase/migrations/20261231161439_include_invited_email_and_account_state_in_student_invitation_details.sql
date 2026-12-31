CREATE OR REPLACE FUNCTION public.get_student_invitation_details(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_subjects text[];
  v_duration integer;
  v_studio_name text;
  v_invited_email text;
  v_account_status text;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_hash bytea;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' THEN
    RETURN NULL;
  END IF;

  v_hash := extensions.digest(p_token, 'sha256');

  -- Keep the existing global and per-token lookup protections.
  INSERT INTO private.invitation_lookup_rate_limits AS limits
    (window_start, scope_key, request_count)
  VALUES (v_window, 'global', 1)
  ON CONFLICT (window_start, scope_key) DO UPDATE
    SET request_count = limits.request_count + 1
    WHERE limits.request_count < 600;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_LOOKUP_RATE_LIMIT' USING errcode = 'PT429';
  END IF;

  DELETE FROM private.invitation_lookup_rate_limits
  WHERE window_start < v_window - interval '2 minutes';

  INSERT INTO private.invitation_lookup_rate_limits AS limits
    (window_start, scope_key, request_count)
  VALUES (v_window, encode(v_hash, 'hex'), 1)
  ON CONFLICT (window_start, scope_key) DO UPDATE
    SET request_count = limits.request_count + 1
    WHERE limits.request_count < 30;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITATION_LOOKUP_RATE_LIMIT' USING errcode = 'PT429';
  END IF;

  SELECT
    i.subjects,
    i.lesson_duration_minutes,
    s.name,
    i.invited_email
  INTO
    v_subjects,
    v_duration,
    v_studio_name,
    v_invited_email
  FROM private.studio_invitations i
  JOIN public.studios s ON s.id = i.studio_id
  WHERE i.token_hash = v_hash
    AND i.accepted_at IS NULL
    AND i.revoked_at IS NULL
    AND i.expires_at > now();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT
    CASE
      WHEN u.email_confirmed_at IS NOT NULL THEN 'confirmed'
      ELSE 'unconfirmed'
    END
  INTO v_account_status
  FROM auth.users u
  WHERE lower(u.email) = v_invited_email
  ORDER BY u.created_at
  LIMIT 1;

  IF NOT FOUND THEN
    v_account_status := 'new';
  END IF;

  RETURN jsonb_build_object(
    'studio_name', v_studio_name,
    'subjects', coalesce(v_subjects, '{}'::text[]),
    'lesson_duration_minutes', v_duration,
    'invited_email', v_invited_email,
    'account_status', v_account_status
  );
END;
$function$;
