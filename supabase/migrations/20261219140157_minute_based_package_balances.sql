-- Move purchased lesson packages from whole-session units to a shared millisecond balance.
-- Existing completed package lessons are migrated to their verified actual duration.
alter table public.lesson_packages
  add column if not exists total_ms bigint
  generated always as (duration_minutes::bigint * total_lessons::bigint * 60000) stored;

alter table public.lesson_package_ledger
  add column if not exists quantity_ms bigint not null default 0;

update public.lesson_package_ledger l
set quantity_ms = l.quantity::bigint * p.duration_minutes::bigint * 60000
from public.lesson_packages p
where p.id = l.package_id and l.quantity_ms = 0;

-- Reconcile historical package debits against the verified Fair Time duration.
-- If a historical session has no verified duration, retain the original planned charge.
update public.lesson_package_ledger l
set quantity_ms = case
  when r.actual_ms > 0 and r.source in ('online','in_person') then r.actual_ms
  else r.planned_ms
end
from public.lesson_time_records r
where r.lesson_id = l.lesson_id
  and r.package_id = l.package_id
  and l.entry_type = 'debit'
  and l.idempotency_key like 'lesson-complete:%'
  and r.state = 'settled'
  and r.planned_ms > 0;

alter table public.lesson_package_ledger
  drop constraint if exists lesson_package_ledger_quantity_ms_check;
alter table public.lesson_package_ledger
  add constraint lesson_package_ledger_quantity_ms_check check (quantity_ms > 0);

alter table public.lessons
  drop constraint if exists lessons_duration_minutes_check;
alter table public.lessons
  add constraint lessons_duration_minutes_check
  check (duration_minutes between 5 and 240 and duration_minutes % 5 = 0);

create or replace function private.validate_lesson_package()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_used_ms bigint;
  v_reserved_ms bigint;
begin
  if auth.uid() is null or not private.is_studio_staff(new.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.created_by <> auth.uid() then
      raise exception 'PACKAGE_CREATOR_MISMATCH' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.student_profiles sp
      join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
      where sp.id = new.student_profile_id and sp.studio_id = new.studio_id
        and sm.role = 'student' and sm.status = 'active'
    ) then
      raise exception 'STUDENT_NOT_ACTIVE_IN_STUDIO' using errcode = '23514';
    end if;
  else
    if new.studio_id <> old.studio_id
      or new.student_profile_id <> old.student_profile_id
      or new.created_by <> old.created_by then
      raise exception 'PACKAGE_OWNERSHIP_FIELDS_IMMUTABLE' using errcode = '23514';
    end if;

    select coalesce(sum(case when entry_type = 'debit' then quantity_ms else -quantity_ms end),0)
      into v_used_ms
      from public.lesson_package_ledger where package_id = old.id;

    select coalesce(sum(duration_minutes::bigint * 60000),0)
      into v_reserved_ms
      from public.lessons where package_id = old.id and status = 'scheduled';

    if new.total_ms < v_used_ms + v_reserved_ms then
      raise exception 'PACKAGE_TOTAL_BELOW_USED_AND_RESERVED_BALANCE' using errcode = '23514';
    end if;
    if new.payment_status = 'refunded' and (v_used_ms > 0 or v_reserved_ms > 0) then
      raise exception 'PACKAGE_ALREADY_USED_OR_RESERVED_CANNOT_REFUND' using errcode = '23514';
    end if;
    if new.status <> 'active' and v_reserved_ms > 0 then
      raise exception 'PACKAGE_HAS_RESERVED_LESSONS' using errcode = '23514';
    end if;
    if new.payment_status <> 'paid' and v_reserved_ms > 0 then
      raise exception 'PACKAGE_HAS_RESERVED_LESSONS' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.validate_classroom_lesson()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_package public.lesson_packages%rowtype;
  v_used_ms bigint;
  v_reserved_ms bigint;
begin
  if auth.uid() is null or new.teacher_user_id <> auth.uid()
    or new.created_by <> auth.uid() or not private.is_studio_staff(new.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.student_profiles sp
    join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
    where sp.id = new.student_profile_id and sp.studio_id = new.studio_id
      and sm.role = 'student' and sm.status = 'active'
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
    select * into v_package from public.lesson_packages
    where id = new.package_id and studio_id = new.studio_id
      and student_profile_id = new.student_profile_id for update;
    if not found then raise exception 'PACKAGE_NOT_ASSIGNED_TO_STUDENT' using errcode = '23514'; end if;
    if v_package.payment_status <> 'paid' or v_package.status <> 'active' then
      raise exception 'PACKAGE_NOT_ACTIVE_OR_PAID' using errcode = '23514';
    end if;
    if v_package.subject <> new.subject then
      raise exception 'PACKAGE_SUBJECT_OR_DURATION_MISMATCH' using errcode = '23514';
    end if;

    select coalesce(sum(case when entry_type = 'debit' then quantity_ms else -quantity_ms end),0)
      into v_used_ms from public.lesson_package_ledger where package_id = v_package.id;
    select coalesce(sum(duration_minutes::bigint * 60000),0)
      into v_reserved_ms from public.lessons
      where package_id = v_package.id and status = 'scheduled'
        and (tg_op <> 'UPDATE' or id <> new.id);

    if v_package.total_ms - v_used_ms - v_reserved_ms < new.duration_minutes::bigint * 60000 then
      raise exception 'PACKAGE_TIME_BALANCE_INSUFFICIENT' using errcode = '23514';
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

-- Package lesson time is now charged directly to the selected package. The separate
-- Fair Time credit bank remains only for legacy/non-package compensation lessons.
create or replace function private.fair_time_balance(p_studio uuid,p_student uuid,p_subject text)
returns bigint language sql volatile security definer set search_path='' as $$
  select greatest(0,coalesce(sum(credit_ms-compensated_ms),0)::bigint)
  from public.lesson_time_records
  where studio_id=p_studio and student_profile_id=p_student and subject=p_subject
    and state='settled' and package_id is null;
$$;

create or replace function private.fair_time_settle_lesson()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  r public.lesson_time_records%rowtype;
  owed bigint;
  deficit bigint:=0;
  compensation bigint:=0;
  bonus bigint:=0;
begin
  if old.status=new.status or new.status not in ('completed','cancelled') then return new; end if;
  if new.status='cancelled' then
    update public.lesson_time_records set state='cancelled',updated_at=clock_timestamp()
      where lesson_id=new.id and state='tracking';
    return new;
  end if;

  select * into r from public.lesson_time_records where lesson_id=new.id;
  if not found then
    if new.starts_at < (select activated_at from private.fair_time_config where singleton)
      and not new.fair_time_compensation then return new; end if;
    if new.package_id is null and not new.fair_time_compensation then return new; end if;
    perform private.fair_time_record(new,'unverified');
    select * into r from public.lesson_time_records where lesson_id=new.id;
  end if;
  if r.state<>'tracking' then
    raise exception 'FAIR_TIME_ALREADY_SETTLED' using errcode='23514';
  end if;
  if new.delivery_mode='in_person' and not exists(
    select 1 from private.fair_time_physical_confirmations
    where lesson_id=new.id group by lesson_id
    having count(*)=2 and min(minutes)=max(minutes)
  ) then
    raise exception 'FAIR_TIME_PHYSICAL_CONFIRMATION_REQUIRED' using errcode='23514';
  end if;
  if new.delivery_mode='online' and (
    select count(*) from private.fair_time_presence
    where lesson_id=new.id and active and last_seen>clock_timestamp()-interval '25 seconds'
  )=2 then
    raise exception 'FAIR_TIME_ROOM_STILL_ACTIVE' using errcode='23514';
  end if;

  if new.package_id is null and new.fair_time_compensation then
    perform 1 from public.student_profiles where id=new.student_profile_id for update;
    owed:=private.fair_time_balance(new.studio_id,new.student_profile_id,new.subject);
    compensation:=least(owed,r.actual_ms);
    bonus:=greatest(0,r.actual_ms-compensation);
  end if;

  -- Package sessions debit their actual verified duration in the package ledger.
  -- Do not create a second Fair Time credit for the same unused minutes.
  update public.lesson_time_records
    set state='settled',credit_ms=deficit,compensated_ms=compensation,bonus_ms=bonus,
        settled_at=clock_timestamp(),updated_at=clock_timestamp()
    where lesson_id=new.id;
  return new;
end;
$$;

create or replace function private.complete_teacher_lesson_impl(p_lesson_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_lesson public.lessons%rowtype;
  v_package public.lesson_packages%rowtype;
  v_record public.lesson_time_records%rowtype;
  v_actual_ms bigint:=0;
  v_balance_ms bigint:=0;
  v_reserved_ms bigint:=0;
  v_debited boolean:=false;
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode='28000';
  end if;

  select * into v_lesson from public.lessons where id=p_lesson_id for update;
  if not found then raise exception 'LESSON_NOT_FOUND' using errcode='P0002'; end if;
  if v_lesson.teacher_user_id<>auth.uid() or not private.is_studio_staff(v_lesson.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode='42501';
  end if;
  if v_lesson.status<>'scheduled' then raise exception 'LESSON_NOT_SCHEDULED' using errcode='23514'; end if;
  if v_lesson.starts_at>now() then raise exception 'LESSON_NOT_STARTED_YET' using errcode='23514'; end if;

  if v_lesson.package_id is not null then
    select * into v_package from public.lesson_packages where id=v_lesson.package_id for update;
    if not found or v_package.status<>'active' or v_package.payment_status<>'paid' then
      raise exception 'PACKAGE_NOT_ACTIVE_OR_PAID' using errcode='23514';
    end if;

    select * into v_record from public.lesson_time_records where lesson_id=v_lesson.id for update;
    if not found or v_record.state<>'tracking' then
      raise exception 'PACKAGE_TIME_NOT_VERIFIED' using errcode='23514';
    end if;
    if v_record.source='online' and v_record.finalized_at is null then
      raise exception 'PACKAGE_TIME_NOT_FINALIZED' using errcode='23514';
    end if;
    if v_record.source='in_person' and not exists(
      select 1 from private.fair_time_physical_confirmations
      where lesson_id=v_lesson.id group by lesson_id
      having count(*)=2 and min(minutes)=max(minutes)
    ) then
      raise exception 'FAIR_TIME_PHYSICAL_CONFIRMATION_REQUIRED' using errcode='23514';
    end if;
    if v_record.source not in ('online','in_person') or v_record.actual_ms<=0 then
      raise exception 'PACKAGE_TIME_NOT_VERIFIED' using errcode='23514';
    end if;

    v_actual_ms:=v_record.actual_ms;
    insert into public.lesson_package_ledger(
      studio_id,package_id,lesson_id,entry_type,quantity,quantity_ms,note,idempotency_key,created_by
    ) values(
      v_lesson.studio_id,v_package.id,v_lesson.id,'debit',1,v_actual_ms,
      'Actual teaching time: '||round(v_actual_ms/60000.0,2)::text||' minutes',
      'lesson-complete:'||v_lesson.id::text,auth.uid()
    );

    v_debited:=true;
  end if;

  perform set_config('app.classroom_lesson_completion','true',true);
  update public.lessons set status='completed',completed_at=now() where id=v_lesson.id;

  if v_debited then
    select v_package.total_ms
      + coalesce(sum(case when entry_type='credit' then quantity_ms else -quantity_ms end),0)
      into v_balance_ms
      from public.lesson_package_ledger where package_id=v_package.id;
    select coalesce(sum(duration_minutes::bigint*60000),0)
      into v_reserved_ms from public.lessons
      where package_id=v_package.id and status='scheduled';
    v_balance_ms:=v_balance_ms-v_reserved_ms;

    if v_balance_ms<=0 and v_reserved_ms=0 then
      update public.lesson_packages set status='completed'
      where id=v_package.id and status='active';
    end if;
  end if;

  return jsonb_build_object(
    'lesson_id',v_lesson.id,'status','completed','package_debited',v_debited,
    'actual_ms',v_actual_ms,'remaining_ms',v_balance_ms
  );
end;
$$;

create or replace function public.complete_teacher_lesson(p_lesson_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.complete_teacher_lesson_impl(p_lesson_id); $$;

create or replace function public.update_teacher_lesson_package(
  p_package_id uuid,p_subject text,p_duration_minutes integer,p_total_lessons integer,
  p_price_amount numeric,p_purchased_at timestamptz
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  v_package public.lesson_packages%rowtype;
  v_used_ms bigint;
  v_reserved_ms bigint;
begin
  if auth.uid() is null then raise exception 'AUTHENTICATION_REQUIRED' using errcode='42501'; end if;
  select lp.* into v_package from public.lesson_packages lp
  where lp.id=p_package_id and lp.created_by=auth.uid()
    and private.is_studio_staff(lp.studio_id) for update;
  if not found then raise exception 'PACKAGE_NOT_FOUND_OR_FORBIDDEN' using errcode='42501'; end if;

  if p_subject is null or p_subject not in ('voice','piano')
    or p_duration_minutes is null or p_duration_minutes not in (30,45,60)
    or p_total_lessons is null or p_total_lessons not between 1 and 100
    or (p_price_amount is not null and p_price_amount<0) then
    raise exception 'INVALID_PACKAGE_DETAILS' using errcode='22023';
  end if;

  select coalesce(sum(case when entry_type='debit' then quantity_ms else -quantity_ms end),0)
    into v_used_ms from public.lesson_package_ledger where package_id=p_package_id;
  select coalesce(sum(duration_minutes::bigint*60000),0)
    into v_reserved_ms from public.lessons where package_id=p_package_id and status='scheduled';

  if p_total_lessons::bigint*p_duration_minutes::bigint*60000 < v_used_ms+v_reserved_ms then
    raise exception 'PACKAGE_TOTAL_BELOW_USED_AND_RESERVED_BALANCE' using errcode='23514';
  end if;
  if exists(
    select 1 from public.lessons l where l.package_id=p_package_id and l.status='scheduled'
      and (l.teacher_user_id<>auth.uid() or l.created_by<>auth.uid())
  ) then
    raise exception 'PACKAGE_HAS_LESSONS_OWNED_BY_ANOTHER_TEACHER' using errcode='42501';
  end if;

  update public.lesson_packages set subject=p_subject,duration_minutes=p_duration_minutes,
    total_lessons=p_total_lessons,price_amount=p_price_amount,purchased_at=p_purchased_at
  where id=p_package_id and studio_id=v_package.studio_id;

  return jsonb_build_object(
    'package_id',p_package_id,'updated_scheduled_lessons',0,
    'used_ms',v_used_ms,'reserved_ms',v_reserved_ms,
    'remaining_ms',p_total_lessons::bigint*p_duration_minutes::bigint*60000-v_used_ms-v_reserved_ms
  );
end;
$$;

revoke all on function private.validate_lesson_package() from public,anon,authenticated;
revoke all on function private.validate_classroom_lesson() from public,anon,authenticated;
revoke all on function private.fair_time_balance(uuid,uuid,text) from public,anon,authenticated;
revoke all on function private.fair_time_settle_lesson() from public,anon,authenticated;
revoke all on function private.complete_teacher_lesson_impl(uuid) from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.complete_teacher_lesson_impl(uuid) to authenticated;
revoke all on function public.complete_teacher_lesson(uuid) from public,anon;
grant execute on function public.complete_teacher_lesson(uuid) to authenticated;
revoke all on function public.update_teacher_lesson_package(uuid,text,integer,integer,numeric,timestamptz) from public,anon;
grant execute on function public.update_teacher_lesson_package(uuid,text,integer,integer,numeric,timestamptz) to authenticated;
