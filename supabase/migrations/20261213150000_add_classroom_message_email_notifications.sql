create extension if not exists pg_net;
create extension if not exists pg_cron;

create table private.classroom_message_email_outbox (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.classroom_messages(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed')),
  attempt_count integer not null default 0
    check (attempt_count between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  constraint classroom_message_email_outbox_recipient_unique
    unique (message_id, recipient_user_id)
);

create index classroom_message_email_outbox_pending_idx
  on private.classroom_message_email_outbox (next_attempt_at, created_at)
  where status = 'pending';

create index classroom_message_email_outbox_processing_idx
  on private.classroom_message_email_outbox (locked_at)
  where status = 'processing';

revoke all on table private.classroom_message_email_outbox
  from public, anon, authenticated, service_role;

create or replace function public.verify_classroom_message_email_hook_secret(
  p_secret text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_expected_secret text;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED' using errcode = '42501';
  end if;

  select decrypted_secret
    into v_expected_secret
  from vault.decrypted_secrets
  where name = 'classroom_message_email_hook_secret'
  limit 1;

  return p_secret is not null
    and v_expected_secret is not null
    and length(p_secret) = length(v_expected_secret)
    and extensions.digest(p_secret, 'sha256')
        = extensions.digest(v_expected_secret, 'sha256');
end;
$function$;

revoke all on function public.verify_classroom_message_email_hook_secret(text)
  from public, anon, authenticated;
grant execute on function public.verify_classroom_message_email_hook_secret(text)
  to service_role;

create or replace function public.claim_classroom_message_email_outbox(
  p_limit integer default 10
)
returns table (
  outbox_id uuid,
  message_id uuid,
  recipient_user_id uuid,
  recipient_email text,
  recipient_name text,
  recipient_locale text,
  recipient_role text,
  sender_name text,
  sender_role text,
  student_profile_id uuid,
  message_body text,
  message_created_at timestamptz,
  attempt_count integer
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select outbox.id
    from private.classroom_message_email_outbox as outbox
    where (
      (outbox.status = 'pending' and outbox.next_attempt_at <= now())
      or
      (outbox.status = 'processing' and outbox.locked_at < now() - interval '5 minutes')
    )
      and outbox.attempt_count < 5
    order by outbox.created_at
    for update skip locked
    limit least(greatest(coalesce(p_limit, 10), 1), 20)
  ),
  claimed as (
    update private.classroom_message_email_outbox as outbox
       set status = 'processing',
           locked_at = now(),
           attempt_count = outbox.attempt_count + 1
      from candidates
     where outbox.id = candidates.id
    returning outbox.id, outbox.message_id, outbox.recipient_user_id,
              outbox.attempt_count
  )
  select
    claimed.id,
    claimed.message_id,
    claimed.recipient_user_id,
    recipient_user.email::text,
    coalesce(
      nullif(btrim(recipient_student.preferred_name), ''),
      nullif(btrim(recipient_profile.display_name), ''),
      nullif(split_part(coalesce(recipient_user.email, ''), '@', 1), ''),
      'Melody Voice'
    ),
    case
      when recipient_profile.locale in ('no', 'uk', 'ru', 'en') then recipient_profile.locale
      else 'no'
    end,
    recipient_member.role,
    coalesce(
      case
        when sender_member.role = 'student' then nullif(btrim(sender_student.preferred_name), '')
        else nullif(btrim(sender_profile.display_name), '')
      end,
      nullif(split_part(coalesce(sender_user.email, ''), '@', 1), ''),
      'Melody Voice'
    ),
    sender_member.role,
    message.student_profile_id,
    message.body,
    message.created_at,
    claimed.attempt_count
  from claimed
  join public.classroom_messages as message
    on message.id = claimed.message_id
  left join auth.users as recipient_user
    on recipient_user.id = claimed.recipient_user_id
  left join public.studio_members as recipient_member
    on recipient_member.user_id = claimed.recipient_user_id
   and recipient_member.studio_id = message.studio_id
   and recipient_member.status = 'active'
  left join public.student_profiles as recipient_student
    on recipient_student.studio_member_id = recipient_member.id
   and recipient_student.studio_id = message.studio_id
  left join public.profiles as recipient_profile
    on recipient_profile.user_id = claimed.recipient_user_id
  left join public.studio_members as sender_member
    on sender_member.user_id = message.sender_user_id
   and sender_member.studio_id = message.studio_id
  left join auth.users as sender_user
    on sender_user.id = message.sender_user_id
  left join public.profiles as sender_profile
    on sender_profile.user_id = message.sender_user_id
  left join public.student_profiles as sender_student
    on sender_student.studio_member_id = sender_member.id
   and sender_student.studio_id = message.studio_id;
end;
$function$;

revoke all on function public.claim_classroom_message_email_outbox(integer)
  from public, anon, authenticated;
grant execute on function public.claim_classroom_message_email_outbox(integer)
  to service_role;

create or replace function public.mark_classroom_message_email_sent(
  p_outbox_id uuid,
  p_provider_message_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_updated integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED' using errcode = '42501';
  end if;

  update private.classroom_message_email_outbox
     set status = 'sent',
         sent_at = now(),
         provider_message_id = left(coalesce(p_provider_message_id, ''), 255),
         last_error = null,
         locked_at = null,
         next_attempt_at = null
   where id = p_outbox_id
     and status = 'processing';

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

revoke all on function public.mark_classroom_message_email_sent(uuid, text)
  from public, anon, authenticated;
grant execute on function public.mark_classroom_message_email_sent(uuid, text)
  to service_role;

create or replace function public.mark_classroom_message_email_failed(
  p_outbox_id uuid,
  p_error text,
  p_retryable boolean default true
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_updated integer;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED' using errcode = '42501';
  end if;

  update private.classroom_message_email_outbox
     set status = case
           when coalesce(p_retryable, false) and attempt_count < 5 then 'pending'
           else 'failed'
         end,
         next_attempt_at = case
           when coalesce(p_retryable, false) and attempt_count < 5 then
             now() + case attempt_count
               when 1 then interval '1 minute'
               when 2 then interval '5 minutes'
               when 3 then interval '15 minutes'
               else interval '1 hour'
             end
           else null
         end,
         last_error = left(coalesce(p_error, 'Email delivery failed.'), 1000),
         locked_at = null
   where id = p_outbox_id
     and status = 'processing';

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

revoke all on function public.mark_classroom_message_email_failed(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.mark_classroom_message_email_failed(uuid, text, boolean)
  to service_role;

create or replace function private.dispatch_pending_classroom_message_emails()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_project_url text;
  v_anon_key text;
  v_hook_secret text;
begin
  select decrypted_secret into v_project_url
  from vault.decrypted_secrets
  where name = 'classroom_message_email_project_url'
  limit 1;

  select decrypted_secret into v_anon_key
  from vault.decrypted_secrets
  where name = 'classroom_message_email_anon_key'
  limit 1;

  select decrypted_secret into v_hook_secret
  from vault.decrypted_secrets
  where name = 'classroom_message_email_hook_secret'
  limit 1;

  if coalesce(v_project_url, '') = ''
    or coalesce(v_anon_key, '') = ''
    or coalesce(v_hook_secret, '') = '' then
    raise warning 'Classroom message email dispatch is not configured; queued messages remain pending.';
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_project_url, '/') || '/functions/v1/send-classroom-message-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_anon_key,
      'apikey', v_anon_key,
      'x-classroom-email-hook-secret', v_hook_secret
    ),
    body := jsonb_build_object('source', 'classroom-message-insert'),
    timeout_milliseconds := 5000
  );
end;
$function$;

revoke all on function private.dispatch_pending_classroom_message_emails()
  from public, anon, authenticated, service_role;

create or replace function private.enqueue_classroom_message_email_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sender_role text;
begin
  select member.role
    into v_sender_role
  from public.studio_members as member
  where member.studio_id = new.studio_id
    and member.user_id = new.sender_user_id
    and member.status = 'active'
  limit 1;

  if v_sender_role = 'student' then
    insert into private.classroom_message_email_outbox (
      message_id, recipient_user_id
    )
    select new.id, member.user_id
    from public.studio_members as member
    where member.studio_id = new.studio_id
      and member.role in ('owner', 'teacher')
      and member.status = 'active'
      and member.user_id <> new.sender_user_id
    on conflict (message_id, recipient_user_id) do nothing;
  elsif v_sender_role in ('owner', 'teacher') then
    insert into private.classroom_message_email_outbox (
      message_id, recipient_user_id
    )
    select new.id, member.user_id
    from public.student_profiles as student
    join public.studio_members as member
      on member.id = student.studio_member_id
     and member.studio_id = student.studio_id
    where student.id = new.student_profile_id
      and student.studio_id = new.studio_id
      and member.role = 'student'
      and member.status = 'active'
      and member.user_id <> new.sender_user_id
    on conflict (message_id, recipient_user_id) do nothing;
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

create trigger classroom_messages_enqueue_email_notifications
  after insert on public.classroom_messages
  for each row
  execute function private.enqueue_classroom_message_email_notifications();

select cron.schedule(
  'classroom-message-email-dispatch',
  '* * * * *',
  'select private.dispatch_pending_classroom_message_emails();'
);
