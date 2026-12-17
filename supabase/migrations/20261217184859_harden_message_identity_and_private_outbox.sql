-- Keep privileged identity resolution outside the API-exposed public schema.
alter function public.get_classroom_message_teacher_name(uuid, uuid) set schema private;

create function public.get_classroom_message_teacher_name(
  p_student_profile_id uuid, p_sender_user_id uuid
) returns text
language sql stable security invoker set search_path = ''
as $$
  select private.get_classroom_message_teacher_name(p_student_profile_id, p_sender_user_id);
$$;

revoke all on function public.get_classroom_message_teacher_name(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_classroom_message_teacher_name(uuid, uuid) to authenticated;
revoke all on function private.get_classroom_message_teacher_name(uuid, uuid) from public, anon, authenticated;
grant execute on function private.get_classroom_message_teacher_name(uuid, uuid) to authenticated;

-- The queue is only accessed by privileged server-side workers and triggers.
-- RLS without client policies provides defense in depth if a grant changes.
alter table private.classroom_message_email_outbox enable row level security;
