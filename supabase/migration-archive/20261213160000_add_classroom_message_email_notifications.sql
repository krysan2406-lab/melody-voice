-- Email notifications for private student/teacher classroom messages.
-- The message itself is always committed first. Email delivery is asynchronous and retryable.

create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.classroom_message_email_outbox (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.classroom_messages(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  recipient_role text not null check (recipient_role in ('owner', 'teacher', 'student')),
  dispatch_token text not null default encode(extensions.gen_random_bytes(32), 'hex')
    check (dispatch_token ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_attempt_at timestamptz,
  sent_at timestamptz,
  resend_email_id text,
  last_error text,
  created_at timestamptz not null default now(),
  constraint classroom_message_email_outbox_message_recipient_key
    unique (message_id, recipient_user_id)
);

create index if not exists classroom_message_email_outbox_dispatch_idx
  on public.classroom_message_email_outbox (next_attempt_at, locked_until, created_at)
  where status in ('pending', 'processing');

alter table public.classroom_message_email_outbox enable row level security;
revoke all on public.classroom_message_email_outbox from public, anon, authenticated;
grant select, update on public.classroom_message_email_outbox to service_role;

comment on table public.classroom_message_email_outbox is
  'Private server-side delivery queue for email copies of classroom messages. Contains no message body or email address.';

create or replace function private.request_classroom_message_email(
  p_outbox_id uuid,
  p_dispatch_token text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform net.http_post(
    url := 'https://ljnxozzpbbrtwhthjsdi.supabase.co/functions/v1/send-classroom-message-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'sb_publishable_k9AV_8PZubEmivGUGqEDJA_NnoUHSBQ'
    ),
    body := jsonb_build_object(
      'outbox_id', p_outbox_id,
      'token', p_dispatch_token
    ),
    timeout_milliseconds := 10000
  );
exception
  when others then
    raise warning 'Could not queue classroom message email for outbox %: %',
      p_outbox_id, SQLERRM;
end;
$function$;

revoke all on function private.request_classroom_message_email(uuid, text)
  from public, anon, authenticated;

create or replace function private.enqueue_classroom_message_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sender_role text;
  v_sender_member_id uuid;
  v_student_member_id uuid;
  v_student_user_id uuid;
  v_assigned_staff_user_id uuid;
  v_recipient record;
  v_outbox_id uuid;
  v_dispatch_token text;
begin
  select sm.id, sm.role
    into v_sender_member_id, v_sender_role
  from public.studio_members sm
  where sm.studio_id = new.studio_id
    and sm.user_id = new.sender_user_id
    and sm.status = 'active'
  limit 1;

  if v_sender_role = 'student' then
    select student_member.id, student_member.user_id, student_member.invited_by
      into v_student_member_id, v_student_user_id, v_assigned_staff_user_id
    from public.student_profiles sp
    join public.studio_members student_member
      on student_member.id = sp.studio_member_id
     and student_member.studio_id = sp.studio_id
    where sp.id = new.student_profile_id
      and sp.studio_id = new.studio_id
      and student_member.role = 'student'
      and student_member.status = 'active'
    limit 1;

    if v_student_member_id is null
      or v_student_member_id <> v_sender_member_id
      or v_student_user_id <> new.sender_user_id then
      return new;
    end if;

    if v_assigned_staff_user_id is not null and not exists (
      select 1
      from public.studio_members staff
      where staff.studio_id = new.studio_id
        and staff.user_id = v_assigned_staff_user_id
        and staff.role in ('owner', 'teacher')
        and staff.status = 'active'
    ) then
      v_assigned_staff_user_id := null;
    end if;

  elsif v_sender_role in ('owner', 'teacher') then
    select student_member.id, student_member.user_id
      into v_student_member_id, v_student_user_id
    from public.student_profiles sp
    join public.studio_members student_member
      on student_member.id = sp.studio_member_id
     and student_member.studio_id = sp.studio_id
    where sp.id = new.student_profile_id
      and sp.studio_id = new.studio_id
      and student_member.role = 'student'
      and student_member.status = 'active'
    limit 1;

    if v_student_member_id is null or v_student_user_id is null then
      return new;
    end if;
  else
    return new;
  end if;

  for v_recipient in
    select sm.user_id, sm.role
    from public.studio_members sm
    where sm.studio_id = new.studio_id
      and sm.status = 'active'
      and sm.user_id <> new.sender_user_id
      and (
        (
          v_sender_role = 'student'
          and sm.role in ('owner', 'teacher')
          and (v_assigned_staff_user_id is null or sm.user_id = v_assigned_staff_user_id)
        )
        or
        (
          v_sender_role in ('owner', 'teacher')
          and sm.role = 'student'
          and sm.user_id = v_student_user_id
        )
      )
    order by sm.user_id
  loop
    insert into public.classroom_message_email_outbox (
      message_id,
      recipient_user_id,
      recipient_role
    )
    values (
      new.id,
      v_recipient.user_id,
      v_recipient.role
    )
    on conflict (message_id, recipient_user_id) do nothing
    returning id, dispatch_token
      into v_outbox_id, v_dispatch_token;

    if found then
      perform private.request_classroom_message_email(v_outbox_id, v_dispatch_token);
    end if;
  end loop;

  return new;
exception
  when others then
    -- Email queue failures must never roll back a message already being sent in the portal.
    raise warning 'Could not create classroom email notification for message %: %',
      new.id, SQLERRM;
    return new;
end;
$function$;

revoke all on function private.enqueue_classroom_message_email()
  from public, anon, authenticated;

drop trigger if exists classroom_messages_enqueue_email on public.classroom_messages;
create trigger classroom_messages_enqueue_email
  after insert on public.classroom_messages
  for each row
  execute function private.enqueue_classroom_message_email();

create or replace function private.dispatch_pending_classroom_message_emails()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_notice record;
begin
  for v_notice in
    select outbox.id, outbox.dispatch_token
    from public.classroom_message_email_outbox outbox
    where outbox.status in ('pending', 'processing')
      and outbox.next_attempt_at <= now()
      and (outbox.locked_until is null or outbox.locked_until <= now())
      and outbox.attempts < 5
    order by outbox.created_at
    limit 100
  loop
    perform private.request_classroom_message_email(v_notice.id, v_notice.dispatch_token);
  end loop;
end;
$function$;

revoke all on function private.dispatch_pending_classroom_message_emails()
  from public, anon, authenticated;

do $schedule$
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

  perform cron.schedule(
    'classroom-message-email-retry',
    '* * * * *',
    'select private.dispatch_pending_classroom_message_emails();'
  );
end
$schedule$;
