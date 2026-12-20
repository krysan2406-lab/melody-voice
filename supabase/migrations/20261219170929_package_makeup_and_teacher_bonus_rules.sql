-- Package lessons use a five-minute early-finish tolerance. Verified shortfalls
-- beyond that tolerance become make-up debt; verified overrun repays that debt
-- first, and any remainder is teacher bonus. Package debits never exceed the
-- scheduled lesson duration.
create or replace function private.fair_time_balance(p_studio uuid,p_student uuid,p_subject text)
returns bigint language sql volatile security definer set search_path='' as $$
  select greatest(0,coalesce(sum(credit_ms-compensated_ms),0)::bigint)
  from public.lesson_time_records
  where studio_id=p_studio and student_profile_id=p_student and subject=p_subject
    and state='settled';
$$;

create or replace function private.fair_time_settle_lesson()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  r public.lesson_time_records%rowtype;
  owed bigint:=0;
  deficit bigint:=0;
  compensation bigint:=0;
  bonus bigint:=0;
  overrun bigint:=0;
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

  perform 1 from public.student_profiles where id=new.student_profile_id for update;
  owed:=private.fair_time_balance(new.studio_id,new.student_profile_id,new.subject);

  if new.fair_time_compensation then
    compensation:=least(owed,r.actual_ms);
    bonus:=greatest(0,r.actual_ms-compensation);
  elsif new.package_id is not null then
    -- A shortfall of up to and including five minutes is treated as a full lesson.
    -- A larger shortfall becomes make-up debt for a future overrun/compensation.
    if r.actual_ms < greatest(0,r.planned_ms-300000) then
      deficit:=r.planned_ms-r.actual_ms;
    end if;

    -- Only time beyond the scheduled duration can repay existing make-up debt.
    overrun:=greatest(0,r.actual_ms-r.planned_ms);
    compensation:=least(owed,overrun);
    bonus:=greatest(0,overrun-compensation);
  end if;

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
  v_billable_ms bigint:=0;
  v_balance_ms bigint:=0;
  v_reserved_ms bigint:=0;
  v_makeup_balance_ms bigint:=0;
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
    -- The package is charged no more than planned time. If the verified
    -- shortfall is <= 5 minutes, charge the full planned duration.
    v_billable_ms:=case
      when v_actual_ms >= greatest(0,v_record.planned_ms-300000) then v_record.planned_ms
      else v_actual_ms
    end;

    insert into public.lesson_package_ledger(
      studio_id,package_id,lesson_id,entry_type,quantity,quantity_ms,note,idempotency_key,created_by
    ) values(
      v_lesson.studio_id,v_package.id,v_lesson.id,'debit',1,v_billable_ms,
      'Verified teaching time: '||round(v_actual_ms/60000.0,2)::text||
        ' minutes; package charge: '||round(v_billable_ms/60000.0,2)::text||' minutes',
      'lesson-complete:'||v_lesson.id::text,auth.uid()
    );

    v_debited:=true;
  end if;

  perform set_config('app.classroom_lesson_completion','true',true);
  update public.lessons set status='completed',completed_at=now() where id=v_lesson.id;

  if v_debited then
    select * into v_record from public.lesson_time_records where lesson_id=v_lesson.id;
    v_makeup_balance_ms:=private.fair_time_balance(v_lesson.studio_id,v_lesson.student_profile_id,v_lesson.subject);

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
    'actual_ms',v_actual_ms,'billable_ms',v_billable_ms,
    'makeup_debt_ms',case when v_debited then v_makeup_balance_ms else 0 end,
    'lesson_compensated_ms',case when v_debited then v_record.compensated_ms else 0 end,
    'lesson_bonus_ms',case when v_debited then v_record.bonus_ms else 0 end,
    'remaining_ms',v_balance_ms
  );
end;
$$;

revoke all on function private.fair_time_balance(uuid,uuid,text) from public,anon,authenticated;
revoke all on function private.fair_time_settle_lesson() from public,anon,authenticated;
revoke all on function private.complete_teacher_lesson_impl(uuid) from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.complete_teacher_lesson_impl(uuid) to authenticated;
