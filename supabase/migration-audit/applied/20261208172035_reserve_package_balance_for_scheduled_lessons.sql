create or replace function private.validate_lesson_package()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    if not exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = new.student_profile_id
        and sp.studio_id = new.studio_id
        and sm.role = 'student'
        and sm.status = 'active'
    ) then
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
$$;

create or replace function private.validate_classroom_lesson()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

  if not exists (
    select 1
    from public.student_profiles sp
    join public.studio_members sm
      on sm.id = sp.studio_member_id
     and sm.studio_id = sp.studio_id
    where sp.id = new.student_profile_id
      and sp.studio_id = new.studio_id
      and sm.role = 'student'
      and sm.status = 'active'
  ) then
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
$$;

revoke all on function private.validate_lesson_package() from public, anon, authenticated;
revoke all on function private.validate_classroom_lesson() from public, anon, authenticated;
