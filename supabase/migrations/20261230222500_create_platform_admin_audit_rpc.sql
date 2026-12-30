-- Centralized audit writer for privileged Edge Functions.
-- Only service_role may call this RPC; the actor must still be on the admin allowlist.
create or replace function public.log_platform_admin_audit(
  p_actor_user_id uuid,
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_user_id is null
     or not exists (
       select 1 from private.platform_admins pa
       where pa.user_id = p_actor_user_id
     ) then
    raise exception 'Platform administrator access required';
  end if;

  if p_action is null or char_length(trim(p_action)) not between 1 and 120 then
    raise exception 'Invalid audit action';
  end if;

  if p_details is null or jsonb_typeof(p_details) <> 'object' then
    raise exception 'Audit details must be a JSON object';
  end if;

  insert into private.admin_audit_log (
    actor_user_id, action, target_type, target_id, details
  ) values (
    p_actor_user_id, trim(p_action), p_target_type, p_target_id, p_details
  );
end;
$function$;

revoke all on function public.log_platform_admin_audit(uuid, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.log_platform_admin_audit(uuid, text, text, text, jsonb)
  to service_role;

comment on function public.log_platform_admin_audit(uuid, text, text, text, jsonb) is
  'Server-only audit writer. Requires a valid platform admin actor; callable only by service_role.';
