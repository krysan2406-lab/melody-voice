-- Support safe removal of teacher/student access without deleting learning or payment history.
alter table public.studio_members
  drop constraint if exists studio_members_archive_state_check;

alter table public.studio_members
  add constraint studio_members_archive_state_check
  check (
    archived_at is null
    or (role in ('student', 'teacher') and status = 'suspended')
  );

-- Private directory helper: only the server's service_role may check target admin IDs.
create or replace function public.admin_get_platform_admin_ids(p_user_ids uuid[])
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(array_agg(pa.user_id), array[]::uuid[])
  from private.platform_admins pa
  where pa.user_id = any(coalesce(p_user_ids, array[]::uuid[]));
$function$;

revoke all on function public.admin_get_platform_admin_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.admin_get_platform_admin_ids(uuid[]) to service_role;

comment on function public.admin_get_platform_admin_ids(uuid[]) is
  'Server-only helper that returns which supplied account IDs are platform admins.';

-- One transactional operation: protect owners/admins, suspend memberships, then write audit.
create or replace function public.admin_remove_classroom_access(
  p_actor_user_id uuid,
  p_target_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_memberships jsonb;
  v_membership_count integer;
  v_updated_count integer;
begin
  if p_actor_user_id is null
     or not exists (
       select 1 from private.platform_admins pa where pa.user_id = p_actor_user_id
     ) then
    raise exception 'PLATFORM_ADMIN_REQUIRED';
  end if;

  if p_target_user_id is null then
    raise exception 'TARGET_USER_REQUIRED';
  end if;

  if p_actor_user_id = p_target_user_id then
    raise exception 'SELF_REMOVAL_NOT_ALLOWED';
  end if;

  if exists (
    select 1 from private.platform_admins pa where pa.user_id = p_target_user_id
  ) then
    raise exception 'PLATFORM_ADMIN_PROTECTED';
  end if;

  if not exists (select 1 from auth.users au where au.id = p_target_user_id) then
    raise exception 'TARGET_USER_NOT_FOUND';
  end if;

  -- Serialize admin removals for this account.
  perform 1
  from public.studio_members sm
  where sm.user_id = p_target_user_id
  for update;

  -- A studio owner must be transferred explicitly before their access can be removed.
  if exists (
    select 1 from public.studio_members sm
    where sm.user_id = p_target_user_id and sm.role = 'owner'
  ) or exists (
    select 1 from public.studios st
    where st.created_by = p_target_user_id
  ) then
    raise exception 'OWNER_TRANSFER_REQUIRED';
  end if;

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'studio_id', sm.studio_id,
          'role', sm.role,
          'prior_status', sm.status
        ) order by sm.studio_id, sm.role
      ),
      '[]'::jsonb
    ),
    count(*)::integer
  into v_memberships, v_membership_count
  from public.studio_members sm
  where sm.user_id = p_target_user_id
    and sm.role in ('student', 'teacher')
    and sm.status in ('active', 'invited');

  if v_membership_count = 0 then
    raise exception 'NO_ACTIVE_CLASSROOM_ACCESS';
  end if;

  update public.studio_members sm
  set status = 'suspended',
      archived_at = now(),
      archived_by = p_actor_user_id
  where sm.user_id = p_target_user_id
    and sm.role in ('student', 'teacher')
    and sm.status in ('active', 'invited');

  get diagnostics v_updated_count = row_count;

  if v_updated_count <> v_membership_count then
    raise exception 'CLASSROOM_ACCESS_CHANGED_RETRY';
  end if;

  perform public.log_platform_admin_audit(
    p_actor_user_id,
    'admin.account.classroom_access_removed',
    'account',
    p_target_user_id::text,
    jsonb_build_object(
      'removed_memberships', v_updated_count,
      'memberships', v_memberships
    )
  );

  return jsonb_build_object(
    'target_user_id', p_target_user_id,
    'removed_memberships', v_updated_count,
    'memberships', v_memberships,
    'status', 'suspended'
  );
end;
$function$;

revoke all on function public.admin_remove_classroom_access(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_remove_classroom_access(uuid, uuid) to service_role;

comment on function public.admin_remove_classroom_access(uuid, uuid) is
  'Server-only transactional removal of student/teacher classroom access. Preserves auth account and learning/payment history; blocks owners and platform admins.';
