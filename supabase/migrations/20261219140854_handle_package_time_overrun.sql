-- Do not close a package when a lesson ran beyond its remaining balance.
-- A negative balance is an explicit overrun that the teacher can resolve by extending the package.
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
  if auth.uid() is null then raise exception 'AUTHENTICATION_REQUIRED' using errcode='28000'; end if;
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
    if v_balance_ms=0 and v_reserved_ms=0 then
      update public.lesson_packages set status='completed'
      where id=v_package.id and status='active';
    end if;
  end if;

  return jsonb_build_object(
    'lesson_id',v_lesson.id,'status','completed','package_debited',v_debited,
    'actual_ms',v_actual_ms,'remaining_ms',v_balance_ms,
    'overrun_ms',greatest(0,-v_balance_ms)
  );
end;
$$;
revoke all on function private.complete_teacher_lesson_impl(uuid) from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.complete_teacher_lesson_impl(uuid) to authenticated;
