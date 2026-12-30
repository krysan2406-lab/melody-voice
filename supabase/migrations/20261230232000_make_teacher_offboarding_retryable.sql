-- Make teacher offboarding idempotent so a failed Storage cleanup can be retried safely.
create or replace function public.admin_offboard_teacher(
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
  v_teacher_count integer;
  v_archived_teacher_count integer;
  v_student_access boolean;
begin
  if p_actor_user_id is null
     or not exists (select 1 from private.platform_admins pa where pa.user_id = p_actor_user_id) then
    raise exception 'PLATFORM_ADMIN_REQUIRED';
  end if;
  if p_target_user_id is null then raise exception 'TARGET_USER_REQUIRED'; end if;
  if p_actor_user_id = p_target_user_id then raise exception 'SELF_OFFBOARD_NOT_ALLOWED'; end if;
  if exists (select 1 from private.platform_admins pa where pa.user_id = p_target_user_id) then
    raise exception 'PLATFORM_ADMIN_PROTECTED';
  end if;
  if not exists (select 1 from auth.users au where au.id = p_target_user_id) then
    raise exception 'TARGET_USER_NOT_FOUND';
  end if;

  perform 1 from public.studio_members sm where sm.user_id = p_target_user_id for update;

  if exists (
    select 1 from public.studio_members sm
    where sm.user_id = p_target_user_id and sm.role = 'owner'
  ) then
    raise exception 'OWNER_TRANSFER_REQUIRED';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'studio_id', sm.studio_id, 'role', sm.role, 'prior_status', sm.status
    ) order by sm.studio_id), '[]'::jsonb), count(*)::integer
    into v_memberships, v_teacher_count
  from public.studio_members sm
  where sm.user_id = p_target_user_id
    and sm.role = 'teacher'
    and sm.status in ('active','invited');

  if v_teacher_count = 0 then
    select count(*)::integer into v_archived_teacher_count
    from public.studio_members sm
    where sm.user_id = p_target_user_id
      and sm.role = 'teacher'
      and sm.status = 'suspended'
      and sm.archived_at is not null;
    if coalesce(v_archived_teacher_count,0) = 0 then
      raise exception 'NO_ACTIVE_TEACHER_ACCESS';
    end if;
  else
    update public.studio_members sm
    set status = 'suspended', archived_at = now(), archived_by = p_actor_user_id
    where sm.user_id = p_target_user_id
      and sm.role = 'teacher'
      and sm.status in ('active','invited');
  end if;

  select exists (
    select 1 from public.studio_members sm
    where sm.user_id = p_target_user_id
      and sm.role = 'student'
      and sm.status = 'active'
  ) into v_student_access;

  perform public.log_platform_admin_audit(
    p_actor_user_id,
    case when v_teacher_count > 0 then 'admin.teacher.offboarded' else 'admin.teacher.storage_cleanup_retried' end,
    'account',
    p_target_user_id::text,
    jsonb_build_object(
      'suspended_teacher_memberships', v_teacher_count,
      'student_access_retained', v_student_access,
      'creator_history_preserved', true,
      'studio_subscription_unchanged', true
    )
  );

  return jsonb_build_object(
    'target_user_id', p_target_user_id,
    'suspended_teacher_memberships', v_teacher_count,
    'student_access_retained', v_student_access,
    'already_offboarded', v_teacher_count = 0,
    'status', 'offboarded'
  );
end;
$function$;
revoke all on function public.admin_offboard_teacher(uuid,uuid) from public, anon, authenticated;
grant execute on function public.admin_offboard_teacher(uuid,uuid) to service_role;
