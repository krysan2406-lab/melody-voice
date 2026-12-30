-- Keep the public RPC as a non-privileged invoker function.
-- It can only observe the caller's own admin allowlist row through RLS.
drop policy if exists platform_admins_self_check on private.platform_admins;
create policy platform_admins_self_check
  on private.platform_admins
  for select
  to authenticated
  using (user_id = (select auth.uid()));

grant usage on schema private to authenticated;
grant select on table private.platform_admins to authenticated;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1
    from private.platform_admins pa
    where pa.user_id = (select auth.uid())
  );
$function$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

comment on function public.is_platform_admin() is
  'RLS-protected self-check for the current authenticated caller. Uses invoker rights and reveals no other admin identities.';
