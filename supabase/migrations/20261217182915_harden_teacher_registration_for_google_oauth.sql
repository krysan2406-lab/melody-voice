-- Harden existing teacher registration for Google OAuth and password sign-in.
-- Preserve active teacher access and existing student data; no access is granted from user metadata.
CREATE OR REPLACE FUNCTION private.complete_classroom_teacher_setup_impl(
  p_teaching_subjects text[],
  p_default_lesson_duration_minutes integer,
  p_locale text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_studio_id uuid;
  v_role text;
  v_subjects text[] := ARRAY[]::text[];
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING errcode = '28000';
  END IF;

  -- Serialize both teacher-creation paths for the same authenticated user.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 20261217));
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_user_id AND u.email IS NOT NULL AND u.email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'VERIFIED_EMAIL_REQUIRED' USING errcode = '42501';
  END IF;

  IF p_teaching_subjects IS NULL
     OR cardinality(p_teaching_subjects) NOT BETWEEN 1 AND 2
     OR EXISTS (
       SELECT 1
       FROM unnest(p_teaching_subjects) AS requested_subject
       WHERE requested_subject NOT IN ('voice', 'piano')
     ) THEN
    RAISE EXCEPTION 'Select at least one supported teaching subject'
      USING errcode = '22023';
  END IF;

  IF 'voice' = ANY(p_teaching_subjects) THEN
    v_subjects := v_subjects || ARRAY['voice']::text[];
  END IF;
  IF 'piano' = ANY(p_teaching_subjects) THEN
    v_subjects := v_subjects || ARRAY['piano']::text[];
  END IF;

  IF p_default_lesson_duration_minutes IS NULL OR p_default_lesson_duration_minutes NOT IN (30, 45, 60) THEN
    RAISE EXCEPTION 'Lesson duration must be 30, 45, or 60 minutes'
      USING errcode = '22023';
  END IF;

  IF p_locale IS NULL OR p_locale NOT IN ('no', 'uk', 'ru') THEN
    RAISE EXCEPTION 'Unsupported interface language'
      USING errcode = '22023';
  END IF;

  SELECT member.studio_id, member.role
    INTO v_studio_id, v_role
  FROM public.studio_members AS member
  WHERE member.user_id = v_user_id
    AND member.status = 'active'
  ORDER BY
    CASE member.role
      WHEN 'owner' THEN 0
      WHEN 'teacher' THEN 1
      ELSE 2
    END,
    member.created_at
  LIMIT 1;

  IF v_studio_id IS NOT NULL THEN
    IF v_role <> 'owner' THEN
      RAISE EXCEPTION 'This account is not allowed to configure a teacher workspace'
        USING errcode = '42501';
    END IF;

    UPDATE public.studios
    SET teaching_subjects = v_subjects,
        default_lesson_duration_minutes = p_default_lesson_duration_minutes,
        updated_at = now()
    WHERE id = v_studio_id
      AND created_by = v_user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The teacher workspace could not be updated'
        USING errcode = '42501';
    END IF;
  ELSE
    -- Archived, suspended and invited members cannot register as a new teacher.
    IF EXISTS (SELECT 1 FROM public.studio_members WHERE user_id = v_user_id) THEN
      RAISE EXCEPTION 'TEACHER_SETUP_MEMBERSHIP_NOT_ALLOWED' USING errcode = '42501';
    END IF;
    INSERT INTO public.studios (
      name,
      timezone,
      created_by,
      teaching_subjects,
      default_lesson_duration_minutes
    )
    VALUES (
      'Lærerområde',
      'Europe/Oslo',
      v_user_id,
      v_subjects,
      p_default_lesson_duration_minutes
    )
    RETURNING id INTO v_studio_id;

    INSERT INTO public.studio_members (studio_id, user_id, role, status)
    VALUES (v_studio_id, v_user_id, 'owner', 'active');
  END IF;

  INSERT INTO public.profiles (user_id, locale)
  VALUES (v_user_id, p_locale)
  ON CONFLICT (user_id)
  DO UPDATE SET
    locale = EXCLUDED.locale,
    updated_at = now();

  RETURN v_studio_id;
END;
$function$;

create or replace function private.create_classroom_studio_impl(
  p_name text,
  p_timezone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_studio_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  -- Serialize both teacher-creation paths for the same authenticated user.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 20261217));
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_user_id AND u.email IS NOT NULL AND u.email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'VERIFIED_EMAIL_REQUIRED' USING errcode = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.studio_members WHERE user_id = v_user_id) THEN
    RAISE EXCEPTION 'TEACHER_SETUP_MEMBERSHIP_NOT_ALLOWED' USING errcode = '42501';
  END IF;

  if p_name is null or char_length(trim(p_name)) not between 1 and 160 then
    raise exception 'Studio name must contain between 1 and 160 characters'
      using errcode = '22023';
  end if;

  if p_timezone is null or char_length(trim(p_timezone)) not between 1 and 80
     or not exists (
       select 1 from pg_catalog.pg_timezone_names
       where name = trim(p_timezone)
     ) then
    raise exception 'A valid IANA timezone is required' using errcode = '22023';
  end if;

  insert into public.studios (name, timezone, created_by)
  values (trim(p_name), trim(p_timezone), v_user_id)
  returning id into v_studio_id;

  insert into public.studio_members (studio_id, user_id, role, status)
  values (v_studio_id, v_user_id, 'owner', 'active');

  return v_studio_id;
end;
$$;
