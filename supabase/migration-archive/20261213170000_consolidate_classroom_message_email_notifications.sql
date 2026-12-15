-- Consolidate message email delivery onto the Vault-authenticated private outbox.
-- Remove the parallel public outbox/dispatcher to prevent duplicate emails.

-- Keep pg_net outside the exposed public schema.
drop extension if exists pg_net;
create extension pg_net with schema extensions;

drop trigger if exists classroom_messages_enqueue_email on public.classroom_messages;
drop function if exists private.enqueue_classroom_message_email();
drop function if exists private.request_classroom_message_email(uuid, text);
drop table if exists public.classroom_message_email_outbox;

do $cleanup$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'classroom-message-email-retry'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;
end
$cleanup$;

create or replace function private.enqueue_classroom_message_email_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sender_role text;
  v_student_invited_by uuid;
begin
  select member.role
    into v_sender_role
  from public.studio_members as member
  where member.studio_id = new.studio_id
    and member.user_id = new.sender_user_id
    and member.status = 'active'
  limit 1;

  if v_sender_role = 'student' then
    select student_member.invited_by
      into v_student_invited_by
    from public.student_profiles as student
    join public.studio_members as student_member
      on student_member.id = student.studio_member_id
     and student_member.studio_id = student.studio_id
    where student.id = new.student_profile_id
      and student.studio_id = new.studio_id
      and student_member.user_id = new.sender_user_id
      and student_member.role = 'student'
      and student_member.status = 'active'
    limit 1;

    if not found then
      return new;
    end if;

    -- Prefer the staff member who invited this student.
    -- If that person is no longer active, fall back to current studio staff.
    if v_student_invited_by is not null and not exists (
      select 1
      from public.studio_members as assigned_staff
      where assigned_staff.studio_id = new.studio_id
        and assigned_staff.user_id = v_student_invited_by
        and assigned_staff.role in ('owner', 'teacher')
        and assigned_staff.status = 'active'
    ) then
      v_student_invited_by := null;
    end if;

    insert into private.classroom_message_email_outbox (
      message_id,
      recipient_user_id
    )
    select new.id, staff.user_id
    from public.studio_members as staff
    where staff.studio_id = new.studio_id
      and staff.role in ('owner', 'teacher')
      and staff.status = 'active'
      and staff.user_id <> new.sender_user_id
      and (v_student_invited_by is null or staff.user_id = v_student_invited_by)
    on conflict (message_id, recipient_user_id) do nothing;

  elsif v_sender_role in ('owner', 'teacher') then
    insert into private.classroom_message_email_outbox (
      message_id,
      recipient_user_id
    )
    select new.id, student_member.user_id
    from public.student_profiles as student
    join public.studio_members as student_member
      on student_member.id = student.studio_member_id
     and student_member.studio_id = student.studio_id
    where student.id = new.student_profile_id
      and student.studio_id = new.studio_id
      and student_member.role = 'student'
      and student_member.status = 'active'
      and student_member.user_id <> new.sender_user_id
    on conflict (message_id, recipient_user_id) do nothing;
  else
    return new;
  end if;

  begin
    perform private.dispatch_pending_classroom_message_emails();
  exception when others then
    raise warning 'Could not dispatch classroom message email notification (SQLSTATE %).', sqlstate;
  end;

  return new;
end;
$function$;

revoke all on function private.enqueue_classroom_message_email_notifications()
  from public, anon, authenticated, service_role;

-- Keep exactly one retry job for the canonical Vault-backed dispatcher.
do $schedule$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'classroom-message-email-dispatch'
  limit 1;

  if v_job_id is null then
    perform cron.schedule(
      'classroom-message-email-dispatch',
      '* * * * *',
      'select private.dispatch_pending_classroom_message_emails();'
    );
  end if;
end
$schedule$;
