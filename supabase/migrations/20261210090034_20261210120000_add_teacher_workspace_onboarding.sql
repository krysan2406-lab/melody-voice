-- Store the teacher's first-use preferences as part of their workspace.
ALTER TABLE public.studios
  ADD COLUMN teaching_subjects text[] NOT NULL DEFAULT ARRAY['voice', 'piano']::text[],
  ADD COLUMN default_lesson_duration_minutes integer NOT NULL DEFAULT 45;

ALTER TABLE public.studios
  ADD CONSTRAINT studios_teaching_subjects_valid
    CHECK (
      teaching_subjects = ARRAY['voice']::text[]
      OR teaching_subjects = ARRAY['piano']::text[]
      OR teaching_subjects = ARRAY['voice', 'piano']::text[]
    ),
  ADD CONSTRAINT studios_default_lesson_duration_valid
    CHECK (default_lesson_duration_minutes IN (30, 45, 60));

COMMENT ON COLUMN public.studios.teaching_subjects IS
  'Subjects enabled for this teacher workspace: voice and/or piano.';
COMMENT ON COLUMN public.studios.default_lesson_duration_minutes IS
  'Default duration used when a teacher creates a new lesson.';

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

  IF p_default_lesson_duration_minutes NOT IN (30, 45, 60) THEN
    RAISE EXCEPTION 'Lesson duration must be 30, 45, or 60 minutes'
      USING errcode = '22023';
  END IF;

  IF p_locale NOT IN ('no', 'uk', 'ru') THEN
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

REVOKE ALL ON FUNCTION private.complete_classroom_teacher_setup_impl(text[], integer, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.complete_classroom_teacher_setup_impl(text[], integer, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_classroom_teacher_setup(
  p_teaching_subjects text[],
  p_default_lesson_duration_minutes integer,
  p_locale text DEFAULT 'no'
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.complete_classroom_teacher_setup_impl(
    p_teaching_subjects,
    p_default_lesson_duration_minutes,
    p_locale
  );
$function$;

REVOKE ALL ON FUNCTION public.complete_classroom_teacher_setup(text[], integer, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_classroom_teacher_setup(text[], integer, text)
  TO authenticated;
