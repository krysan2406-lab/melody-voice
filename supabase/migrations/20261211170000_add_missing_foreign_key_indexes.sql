-- Add indexes for foreign-key columns identified by Supabase's performance advisor.
-- These indexes keep parent-row updates/deletes and related lookups efficient.
create index if not exists classroom_materials_reviewed_by_idx
  on public.classroom_materials (reviewed_by);

create index if not exists classroom_materials_uploaded_by_idx
  on public.classroom_materials (uploaded_by);

create index if not exists classroom_messages_sender_user_id_idx
  on public.classroom_messages (sender_user_id);

create index if not exists classroom_messages_student_profile_id_idx
  on public.classroom_messages (student_profile_id);

create index if not exists lesson_history_actor_user_id_idx
  on public.lesson_history (actor_user_id);

create index if not exists lesson_history_student_profile_id_idx
  on public.lesson_history (student_profile_id);

create index if not exists lesson_package_ledger_created_by_idx
  on public.lesson_package_ledger (created_by);

create index if not exists lesson_packages_created_by_idx
  on public.lesson_packages (created_by);

create index if not exists lesson_packages_student_profile_id_idx
  on public.lesson_packages (student_profile_id);

create index if not exists lessons_cancelled_by_idx
  on public.lessons (cancelled_by);

create index if not exists lessons_created_by_idx
  on public.lessons (created_by);

create index if not exists student_notifications_lesson_id_idx
  on public.student_notifications (lesson_id);
