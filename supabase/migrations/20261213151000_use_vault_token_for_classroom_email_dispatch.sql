create or replace function private.dispatch_pending_classroom_message_emails()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_project_url text;
  v_hook_secret text;
begin
  select decrypted_secret
    into v_project_url
  from vault.decrypted_secrets
  where name = 'classroom_message_email_project_url'
  limit 1;

  select decrypted_secret
    into v_hook_secret
  from vault.decrypted_secrets
  where name = 'classroom_message_email_hook_secret'
  limit 1;

  if coalesce(v_project_url, '') = '' or coalesce(v_hook_secret, '') = '' then
    raise warning 'Classroom message email dispatch is not configured; queued messages remain pending.';
    return;
  end if;

  perform net.http_post(
    url := rtrim(v_project_url, '/') || '/functions/v1/send-classroom-message-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-classroom-email-hook-secret', v_hook_secret
    ),
    body := jsonb_build_object('source', 'classroom-message-insert'),
    timeout_milliseconds := 5000
  );
end;
$function$;

revoke all on function private.dispatch_pending_classroom_message_emails()
  from public, anon, authenticated, service_role;
