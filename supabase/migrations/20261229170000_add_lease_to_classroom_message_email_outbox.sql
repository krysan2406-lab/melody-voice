-- Add lease ownership to classroom message email delivery.
-- Existing processing rows remain recoverable through the legacy locked_at timeout.

alter table private.classroom_message_email_outbox
  add column if not exists lease_id uuid,
  add column if not exists lease_until timestamptz;

create index if not exists classroom_message_email_outbox_lease_idx
  on private.classroom_message_email_outbox (lease_until)
  where status = 'processing';

-- The return shape changes to include lease_id, so recreate this RPC.
drop function if exists public.claim_classroom_message_email_outbox(integer);

create function public.claim_classroom_message_email_outbox(p_limit integer default 10)
returns table (
  outbox_id uuid,
  lease_id uuid,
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
      or (
        outbox.status = 'processing'
        and (
          (outbox.lease_id is not null and coalesce(outbox.lease_until, outbox.locked_at + interval '5 minutes') <= now())
          or (outbox.lease_id is null and outbox.locked_at < now() - interval '5 minutes')
        )
      )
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
        lease_id = gen_random_uuid(),
        lease_until = now() + interval '3 minutes',
        attempt_count = outbox.attempt_count + 1
    from candidates
    where outbox.id = candidates.id
    returning outbox.id, outbox.lease_id, outbox.message_id,
      outbox.recipient_user_id, outbox.attempt_count
  )
  select
    claimed.id,
    claimed.lease_id,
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
  join public.classroom_messages as message on message.id = claimed.message_id
  left join auth.users as recipient_user on recipient_user.id = claimed.recipient_user_id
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
  left join auth.users as sender_user on sender_user.id = message.sender_user_id
  left join public.profiles as sender_profile on sender_profile.user_id = message.sender_user_id
  left join public.student_profiles as sender_student
    on sender_student.studio_member_id = sender_member.id
   and sender_student.studio_id = message.studio_id;
end;
$function$;

revoke all on function public.claim_classroom_message_email_outbox(integer)
  from public, anon, authenticated;
grant execute on function public.claim_classroom_message_email_outbox(integer)
  to service_role;

-- Replace the old non-lease completion RPCs with lease-aware signatures.
drop function if exists public.mark_classroom_message_email_sent(uuid, text);
drop function if exists public.mark_classroom_message_email_failed(uuid, text, boolean);

create function public.mark_classroom_message_email_sent(
  p_outbox_id uuid,
  p_lease_id uuid,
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
      lease_id = null,
      lease_until = null
  where id = p_outbox_id
    and lease_id = p_lease_id
    and status = 'processing'
    and lease_until > now();

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

revoke all on function public.mark_classroom_message_email_sent(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.mark_classroom_message_email_sent(uuid, uuid, text)
  to service_role;

create function public.mark_classroom_message_email_failed(
  p_outbox_id uuid,
  p_lease_id uuid,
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
        else now()
      end,
      last_error = left(coalesce(p_error, 'Email delivery failed.'), 1000),
      locked_at = null,
      lease_id = null,
      lease_until = null
  where id = p_outbox_id
    and lease_id = p_lease_id
    and status = 'processing'
    and lease_until > now();

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

revoke all on function public.mark_classroom_message_email_failed(uuid, uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.mark_classroom_message_email_failed(uuid, uuid, text, boolean)
  to service_role;


-- Clear lease metadata when a recipient opts out while an email is processing.
create or replace function private.cancel_disabled_message_email_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.email_messages_enabled = false
    and (tg_op = 'INSERT' or old.email_messages_enabled is distinct from new.email_messages_enabled) then
    update private.classroom_message_email_outbox
       set status = 'failed',
           locked_at = null,
           lease_id = null,
           lease_until = null,
           last_error = 'Recipient disabled message email notifications.'
     where recipient_user_id = new.user_id
       and status in ('pending', 'processing');
  end if;
  return new;
end;
$function$;
