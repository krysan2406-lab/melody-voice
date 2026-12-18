-- Restrict lesson time accounting records to the staff of the owning studio
-- and the active student attached to the lesson. The previous policy only
-- checked that a lesson with the supplied id existed, allowing any
-- authenticated account to read other studios' time and package accounting.
DROP POLICY IF EXISTS lesson_time_records_participant_read
  ON public.lesson_time_records;

CREATE POLICY lesson_time_records_participant_read
  ON public.lesson_time_records
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.lessons AS l
      WHERE l.id = lesson_time_records.lesson_id
        AND l.studio_id = lesson_time_records.studio_id
        AND l.student_profile_id = lesson_time_records.student_profile_id
        AND (
          private.is_studio_staff(l.studio_id)
          OR EXISTS (
            SELECT 1
            FROM public.student_profiles AS sp
            JOIN public.studio_members AS sm
              ON sm.id = sp.studio_member_id
             AND sm.studio_id = sp.studio_id
            WHERE sp.id = l.student_profile_id
              AND sp.studio_id = l.studio_id
              AND sm.user_id = (SELECT auth.uid())
              AND sm.role = 'student'
              AND sm.status = 'active'
          )
        )
    )
  );
