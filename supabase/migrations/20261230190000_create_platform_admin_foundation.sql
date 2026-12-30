-- Melody Voice Classroom: platform-level administrator foundation.
-- Platform admins are independent of studio_members and never gain tenant membership implicitly.
-- Initial admin assignment is intentionally omitted; add trusted user IDs through a controlled
-- server-side operation after the account identity has been verified.

create table if not exists private.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  note text null check (note is null or char_length(note) <= 500)
);

comment on table private.platform_admins is
  'Trusted allowlist of Melody Voice platform administrators. Not accessible to browser clients.';

create table if not exists private.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid null references auth.users(id) on delete set null,
  action text not null check (char_length(trim(action)) between 1 and 120),
  target_type text null check (target_type is null or char_length(target_type) <= 80),
  target_id text null check (target_id is null or char_length(target_id) <= 200),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_at_idx
  on private.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_actor_created_idx
  on private.admin_audit_log (actor_user_id, created_at desc);
create index if not exists admin_audit_log_target_idx
  on private.admin_audit_log (target_type, target_id, created_at desc)
  where target_type is not null;

comment on table private.admin_audit_log is
  'Append-only audit trail for privileged platform administration, written by trusted server-side functions.';

alter table private.platform_admins enable row level security;
alter table private.admin_audit_log enable row level security;

-- No direct table access for browser roles. Edge Functions use service-role credentials server-side.
revoke all on table private.platform_admins from public, anon, authenticated;
revoke all on table private.admin_audit_log from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on table private.platform_admins to service_role;
grant select, insert on table private.admin_audit_log to service_role;
grant usage, select on sequence private.admin_audit_log_id_seq to service_role;

-- Safe self-check for frontend routing only. This does not authorize admin API operations.
-- Every privileged Edge Function must independently verify the caller against platform_admins.
create or replace function private.is_platform_admin()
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

revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated;

comment on function private.is_platform_admin() is
  'Returns whether the current authenticated user is on the platform admin allowlist. UI gate only; server endpoints must re-check authorization.';
