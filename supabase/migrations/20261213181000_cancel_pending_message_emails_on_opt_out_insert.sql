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
           locked_until = null,
           last_error = 'Recipient disabled message email notifications.'
     where recipient_user_id = new.user_id
       and status in ('pending', 'processing');
  end if;
  return new;
end;
$function$;

revoke all on function private.cancel_disabled_message_email_notifications()
  from public, anon, authenticated, service_role;

drop trigger if exists notification_preferences_cancel_pending_emails
  on public.notification_preferences;

create trigger notification_preferences_cancel_pending_emails
  after insert or update of email_messages_enabled
  on public.notification_preferences
  for each row
  execute function private.cancel_disabled_message_email_notifications();
