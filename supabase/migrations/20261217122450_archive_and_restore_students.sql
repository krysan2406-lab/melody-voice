-- Archive a studio student without deleting their profile, payments or history.
alter table public.studio_members add column archived_at timestamptz,
  add column archived_by uuid references auth.users(id) on delete set null;
alter table public.studio_members add constraint studio_members_archive_state_check
  check (archived_at is null or (role = 'student' and status = 'suspended'));
create index studio_members_archived_by_idx on public.studio_members(archived_by) where archived_by is not null;

-- Staff may see historical profiles; students still need an active membership.
create policy studio_members_select_student_staff on public.studio_members
  for select to authenticated using (role = 'student' and private.is_studio_staff(studio_id));
alter policy student_profiles_select_self_or_staff on public.student_profiles
  using (private.is_studio_staff(studio_id) or exists (
    select 1 from public.studio_members sm
    where sm.id = student_profiles.studio_member_id and sm.studio_id = student_profiles.studio_id
      and sm.role = 'student' and sm.status = 'active' and sm.user_id = (select auth.uid())
  ));
-- Normal UI/API operations must not erase student history.
revoke delete on public.student_profiles from authenticated, anon;
create policy classroom_messages_select_staff_history on public.classroom_messages
  for select to authenticated using (private.is_studio_staff(studio_id));

-- Keep membership changes serialized with lesson/package writes.
CREATE OR REPLACE FUNCTION private.validate_classroom_lesson()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_package public.lesson_packages%rowtype;
  v_remaining integer;
  v_reserved integer;
begin
  if auth.uid() is null
    or new.teacher_user_id <> auth.uid()
    or new.created_by <> auth.uid()
    or not private.is_studio_staff(new.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode = '42501';
  end if;

  perform 1
    from public.student_profiles sp
    join public.studio_members sm
      on sm.id = sp.studio_member_id
     and sm.studio_id = sp.studio_id
    where sp.id = new.student_profile_id
      and sp.studio_id = new.studio_id
      and sm.role = 'student'
      and sm.status = 'active'
    for share of sm;
  if not found then
    raise exception 'STUDENT_NOT_ACTIVE_IN_STUDIO' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and old.status <> 'scheduled' then
    raise exception 'ONLY_SCHEDULED_LESSONS_CAN_BE_EDITED' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and old.status = 'scheduled' and new.status = 'completed'
    and current_setting('app.classroom_lesson_completion', true) is distinct from 'true' then
    raise exception 'USE_COMPLETE_TEACHER_LESSON_RPC' using errcode = '42501';
  end if;

  if new.package_id is not null and new.status = 'scheduled' then
    select * into v_package
    from public.lesson_packages
    where id = new.package_id
      and studio_id = new.studio_id
      and student_profile_id = new.student_profile_id
    for update;

    if not found then
      raise exception 'PACKAGE_NOT_ASSIGNED_TO_STUDENT' using errcode = '23514';
    end if;
    if v_package.payment_status <> 'paid' or v_package.status <> 'active' then
      raise exception 'PACKAGE_NOT_ACTIVE_OR_PAID' using errcode = '23514';
    end if;
    if v_package.subject <> new.subject or v_package.duration_minutes <> new.duration_minutes then
      raise exception 'PACKAGE_SUBJECT_OR_DURATION_MISMATCH' using errcode = '23514';
    end if;

    select
      coalesce(sum(case when entry_type = 'debit' then quantity else -quantity end), 0)
    into v_remaining
    from public.lesson_package_ledger
    where package_id = v_package.id;

    select count(*)::integer
    into v_reserved
    from public.lessons
    where package_id = v_package.id
      and status = 'scheduled'
      and id <> new.id;

    v_remaining := v_package.total_lessons - v_remaining - v_reserved;
    if v_remaining < 1 then
      raise exception 'PACKAGE_BALANCE_EMPTY_OR_RESERVED' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
    new.cancelled_by := auth.uid();
  end if;

  if tg_op = 'UPDATE' and new.status = 'completed' and old.status <> 'completed' then
    new.completed_at := now();
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.validate_lesson_package()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_used integer;
  v_reserved integer;
begin
  if auth.uid() is null or not private.is_studio_staff(new.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.created_by <> auth.uid() then
      raise exception 'PACKAGE_CREATOR_MISMATCH' using errcode = '42501';
    end if;
    perform 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = new.student_profile_id
        and sp.studio_id = new.studio_id
        and sm.role = 'student'
        and sm.status = 'active'
      for share of sm;
    if not found then
      raise exception 'STUDENT_NOT_ACTIVE_IN_STUDIO' using errcode = '23514';
    end if;
  else
    if new.studio_id <> old.studio_id
      or new.student_profile_id <> old.student_profile_id
      or new.created_by <> old.created_by then
      raise exception 'PACKAGE_OWNERSHIP_FIELDS_IMMUTABLE' using errcode = '23514';
    end if;

    select
      coalesce(sum(case when entry_type = 'debit' then quantity else -quantity end), 0)
    into v_used
    from public.lesson_package_ledger
    where package_id = old.id;

    select count(*)::integer
    into v_reserved
    from public.lessons
    where package_id = old.id
      and status = 'scheduled';

    if new.total_lessons < v_used + v_reserved then
      raise exception 'PACKAGE_TOTAL_BELOW_USED_AND_RESERVED_BALANCE' using errcode = '23514';
    end if;
    if new.payment_status = 'refunded' and (v_used > 0 or v_reserved > 0) then
      raise exception 'PACKAGE_ALREADY_USED_OR_RESERVED_CANNOT_REFUND' using errcode = '23514';
    end if;
    if new.status <> 'active' and v_reserved > 0 then
      raise exception 'PACKAGE_HAS_RESERVED_LESSONS' using errcode = '23514';
    end if;
    if new.payment_status <> 'paid' and v_reserved > 0 then
      raise exception 'PACKAGE_HAS_RESERVED_LESSONS' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$function$;

create function private.manage_student_archive_impl(p_student_id uuid, p_action text, p_ack_unused boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_member public.studio_members%rowtype;
  v_scheduled integer;
  v_future integer;
  v_unused integer;
begin
  if auth.uid() is null or p_action is null or p_action not in ('inspect','archive','restore') then
    raise exception 'ARCHIVE_ACCESS_DENIED' using errcode = '42501';
  end if;
  select sm.* into v_member
  from public.student_profiles sp
  join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
  where sp.id = p_student_id and sm.role = 'student' and private.is_studio_staff(sm.studio_id)
  for update of sm;
  if not found then raise exception 'ARCHIVE_ACCESS_DENIED' using errcode = '42501'; end if;

  select count(*)::int, count(*) filter (where starts_at >= now())::int
    into v_scheduled, v_future
    from public.lessons where studio_id = v_member.studio_id and student_profile_id = p_student_id and status = 'scheduled';

  select coalesce(sum(greatest(0, lp.total_lessons - coalesce((
    select sum(case when ll.entry_type = 'debit' then ll.quantity else -ll.quantity end)
    from public.lesson_package_ledger ll where ll.package_id = lp.id
  ), 0))), 0)::int into v_unused
  from public.lesson_packages lp where lp.studio_id = v_member.studio_id
    and lp.student_profile_id = p_student_id and lp.payment_status = 'paid';

  if p_action = 'archive' then
    if v_member.status <> 'active' or v_member.archived_at is not null then
      raise exception 'STUDENT_NOT_ACTIVE' using errcode = '23514';
    end if;
    if v_scheduled > 0 then raise exception 'ARCHIVE_SCHEDULED_LESSONS' using errcode = '23514'; end if;
    if v_unused > 0 and p_ack_unused is distinct from true then
      raise exception 'ARCHIVE_UNUSED_LESSONS' using errcode = '23514';
    end if;
    update public.studio_members set status = 'suspended', archived_at = now(), archived_by = auth.uid()
      where id = v_member.id returning * into v_member;
  elsif p_action = 'restore' then
    if v_member.status <> 'suspended' or v_member.archived_at is null then
      raise exception 'STUDENT_NOT_ARCHIVED' using errcode = '23514';
    end if;
    update public.studio_members set status = 'active', archived_at = null, archived_by = null
      where id = v_member.id returning * into v_member;
  end if;
  return jsonb_build_object('status',v_member.status,'archived_at',v_member.archived_at,
    'scheduled',v_scheduled,'future',v_future,'unused_paid',v_unused);
end $$;

revoke all on function private.manage_student_archive_impl(uuid,text,boolean) from public, anon, authenticated;
grant execute on function private.manage_student_archive_impl(uuid,text,boolean) to authenticated;
create function public.manage_student_archive(p_student_id uuid, p_action text, p_ack_unused boolean default false)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.manage_student_archive_impl(p_student_id,p_action,p_ack_unused);
$$;
revoke all on function public.manage_student_archive(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.manage_student_archive(uuid,text,boolean) to authenticated;
