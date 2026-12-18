-- Merge overlapping permissive SELECT policies without changing their
-- effective OR semantics. This avoids repeated policy evaluation per row.
DROP POLICY IF EXISTS classroom_messages_select_participants
  ON public.classroom_messages;
DROP POLICY IF EXISTS classroom_messages_select_staff_history
  ON public.classroom_messages;

CREATE POLICY classroom_messages_select_access
  ON public.classroom_messages
  FOR SELECT
  TO authenticated
  USING (
    (SELECT private.classroom_message_can_access_thread(
      classroom_messages.studio_id,
      classroom_messages.student_profile_id
    ))
    OR private.is_studio_staff(classroom_messages.studio_id)
  );

DROP POLICY IF EXISTS studio_members_select_self_or_owner
  ON public.studio_members;
DROP POLICY IF EXISTS studio_members_select_student_staff
  ON public.studio_members;

CREATE POLICY studio_members_select_access
  ON public.studio_members
  FOR SELECT
  TO authenticated
  USING (
    studio_members.user_id = (SELECT auth.uid())
    OR private.is_studio_owner(studio_members.studio_id)
    OR (
      studio_members.role = 'student'
      AND private.is_studio_staff(studio_members.studio_id)
    )
  );
