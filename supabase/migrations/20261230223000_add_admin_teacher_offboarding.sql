-- Safe teacher offboarding: suspend teacher memberships and preserve student/business history.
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
  v_student_access boolean;
  v_blocking_subscription boolean;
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
    raise exception 'SELF_OFFBOARD_NOT_ALLOWED';
  end if;

  if exists (
    select 1 from private.platform_admins pa where pa.user_id = p_target_user_id
  ) then
    raise exception 'PLATFORM_ADMIN_PROTECTED';
  end if;

  if not exists (select 1 from auth.users au where au.id = p_target_user_id) then
    raise exception 'TARGET_USER_NOT_FOUND';
  end if;

  perform 1
  from public.studio_members sm
  where sm.user_id = p_target_user_id
  for update;

  if exists (
    select 1 from public.studio_members sm
    where sm.user_id = p_target_user_id and sm.role = 'owner'
  ) or exists (
    select 1 from public.studios st
    where st.created_by = p_target_user_id
  ) then
    raise exception 'OWNER_TRANSFER_REQUIRED';
  end if;

  select exists (
    select 1
    from public.studio_members sm
    join public.teacher_subscriptions ts on ts.studio_id = sm.studio_id
    where sm.user_id = p_target_user_id
      and sm.role = 'teacher'
      and sm.status in ('active','invited')
      and ts.stripe_subscription_id is not null
      and ts.status in ('trialing','active','past_due','incomplete')
  ) into v_blocking_subscription;

  if v_blocking_subscription then
    raise exception 'ACTIVE_STRIPE_SUBSCRIPTION_MUST_BE_CANCELLED';
  end if;

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'studio_id', sm.studio_id,
          'role', sm.role,
          'prior_status', sm.status
        ) order by sm.studio_id
      ),
      '[]'::jsonb
    ),
    count(*)::integer
  into v_memberships, v_teacher_count
  from public.studio_members sm
  where sm.user_id = p_target_user_id
    and sm.role = 'teacher'
    and sm.status in ('active','invited');

  if v_teacher_count = 0 then
    raise exception 'NO_ACTIVE_TEACHER_ACCESS';
  end if;

  update public.studio_members sm
  set status = 'suspended',
      archived_at = now(),
      archived_by = p_actor_user_id
  where sm.user_id = p_target_user_id
    and sm.role = 'teacher'
    and sm.status in ('active','invited');

  select exists (
    select 1 from public.studio_members sm
    where sm.user_id = p_target_user_id
      and sm.role = 'student'
      and sm.status = 'active'
  ) into v_student_access;

  perform public.log_platform_admin_audit(
    p_actor_user_id,
    'admin.teacher.offboarded',
    'account',
    p_target_user_id::text,
    jsonb_build_object(
      'suspended_teacher_memberships', v_teacher_count,
      'student_access_retained', v_student_access
    )
  );

  return jsonb_build_object(
    'target_user_id', p_target_user_id,
    'suspended_teacher_memberships', v_teacher_count,
    'student_access_retained', v_student_access,
    'status', 'offboarded'
  );
end;
$function$;

revoke all on function public.admin_offboard_teacher(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.admin_offboard_teacher(uuid,uuid)
  to service_role;

comment on function public.admin_offboard_teacher(uuid,uuid) is
  'Server-only teacher offboarding. Suspends teacher memberships, protects owners/admins and paid subscriptions, preserves student access and learning/payment history.';
