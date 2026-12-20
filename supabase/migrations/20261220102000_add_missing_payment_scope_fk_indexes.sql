-- Cover the remaining payment-related foreign keys reported by Supabase Database Linter.
-- These indexes support FK checks and joins; they do not change row visibility or data.
create index if not exists lesson_payment_orders_package_scope_idx
  on public.lesson_payment_orders (lesson_package_id, studio_id, student_profile_id);

create index if not exists lesson_payment_orders_teacher_account_scope_idx
  on public.lesson_payment_orders (teacher_payment_account_id, studio_id);

create index if not exists teacher_payment_record_events_actor_user_id_idx
  on public.teacher_payment_record_events (actor_user_id);

create index if not exists teacher_payment_records_recorded_by_idx
  on public.teacher_payment_records (recorded_by);

create index if not exists teacher_payment_records_student_scope_idx
  on public.teacher_payment_records (student_profile_id, studio_id);

create index if not exists teacher_payment_records_updated_by_idx
  on public.teacher_payment_records (updated_by);

create index if not exists teacher_payment_records_voided_by_idx
  on public.teacher_payment_records (voided_by);
