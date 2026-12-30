-- Minimal authenticated self-check for the platform admin Edge Function.
-- The function reveals only whether the caller's own auth.uid() is allowlisted.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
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
  'Returns whether the current authenticated caller is a platform admin. Reveals no other admin identities or data.';
