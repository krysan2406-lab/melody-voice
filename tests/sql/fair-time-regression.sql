\set ON_ERROR_STOP on
begin;
do $test$
declare
  t uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  studio uuid:=gen_random_uuid(); sm uuid:=gen_random_uuid(); sp uuid:=gen_random_uuid();
  pkg uuid:=gen_random_uuid(); pkg2 uuid:=gen_random_uuid(); pkg3 uuid:=gen_random_uuid();
  l1 uuid:=gen_random_uuid(); l2 uuid:=gen_random_uuid(); l3 uuid:=gen_random_uuid(); l4 uuid:=gen_random_uuid();
  l5 uuid:=gen_random_uuid(); l6 uuid:=gen_random_uuid(); l7 uuid:=gen_random_uuid(); l8 uuid:=gen_random_uuid();
  l9 uuid:=gen_random_uuid(); l10 uuid:=gen_random_uuid(); l11 uuid:=gen_random_uuid(); l12 uuid:=gen_random_uuid();
  tc uuid:=gen_random_uuid(); sc uuid:=gen_random_uuid(); result jsonb; rec public.lesson_time_records%rowtype; n bigint;
begin
  insert into auth.users(id,email,raw_user_meta_data) values(t,t||'@example.invalid','{}'),(s,s||'@example.invalid','{}'),(outsider,outsider||'@example.invalid','{}');
  insert into public.studios(id,name,created_by) values(studio,'Fair Time rollback test',t);
  insert into public.studio_members(id,studio_id,user_id,role,status) values(gen_random_uuid(),studio,t,'owner','active');
  -- The owner's AFTER trigger creates a trial subscription before the student joins.
  insert into public.studio_members(id,studio_id,user_id,role,status) values(sm,studio,s,'student','active');
  insert into public.student_profiles(id,studio_id,studio_member_id,preferred_name,subjects) values(sp,studio,sm,'Fair Time test',array['voice']);
  perform set_config('request.jwt.claim.sub',t::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',t,'role','authenticated')::text,true);
  insert into public.lesson_packages(id,studio_id,student_profile_id,subject,duration_minutes,total_lessons,payment_status,purchased_at,created_by)
  values(pkg,studio,sp,'voice',45,7,'paid',now(),t),(pkg2,studio,sp,'voice',45,4,'paid',now(),t);
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(l1,studio,sp,t,pkg,'voice',now()-interval '3 hours',45,t),
        (l2,studio,sp,t,pkg2,'voice',now()-interval '2 hours',45,t),
        (l3,studio,sp,t,pkg2,'voice',now()-interval '1 hour',45,t);
  -- Both participants sign in; join alone cannot earn time.
  result:=public.fair_time_heartbeat(l1,tc,'join');
  if (result->>'actual_ms')::bigint<>0 or (result->>'both_active')::boolean then raise exception 'solo time counted'; end if;
  perform set_config('request.jwt.claim.sub',s::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
  result:=public.fair_time_heartbeat(l1,sc,'join');
  if not (result->>'both_active')::boolean then raise exception 'both participants not recognized'; end if;
  perform pg_sleep(2.15);
  result:=public.fair_time_heartbeat(l1,sc,'beat');
  if (result->>'actual_ms')::bigint<>0 then raise exception 'counted unconfirmed opposite interval'; end if;
  perform set_config('request.jwt.claim.sub',t::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',t,'role','authenticated')::text,true);
  result:=public.fair_time_heartbeat(l1,tc,'beat');
  if (result->>'actual_ms')::bigint<1800 or (result->>'actual_ms')::bigint>3500 then raise exception 'invalid verified overlap %',result; end if;
  n:=(result->>'actual_ms')::bigint;
  update private.fair_time_presence set last_seen=clock_timestamp()-interval '30 seconds' where lesson_id=l1 and role='teacher';
  result:=public.fair_time_heartbeat(l1,tc,'beat');
  if (result->>'actual_ms')::bigint<>n then raise exception 'outage counted'; end if;
  perform public.fair_time_heartbeat(l1,tc,'leave');
  perform set_config('request.jwt.claim.sub',s::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
  perform public.fair_time_heartbeat(l1,sc,'leave');
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
  begin
    perform public.fair_time_heartbeat(l1,gen_random_uuid(),'join');
    raise exception 'outsider accepted';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege('authenticated','public.lesson_time_records','INSERT,UPDATE,DELETE') or has_table_privilege('authenticated','private.fair_time_presence','INSERT,UPDATE,DELETE') then raise exception 'client writes allowed'; end if;
  -- Simulate previously verified intervals of 15 and 60 minutes for arithmetic only.
  update public.lesson_time_records set actual_ms=900000 where lesson_id=l1;
  perform set_config('request.jwt.claim.sub',t::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',t,'role','authenticated')::text,true);
  perform public.complete_teacher_lesson(l1);
  begin
    perform public.complete_teacher_lesson(l1);
    raise exception 'duplicate lesson completion was accepted';
  exception when check_violation then null;
  end;
  if (select count(*) from public.lesson_package_ledger where lesson_id=l1 and entry_type='debit')<>1 then
    raise exception 'duplicate completion created an extra package debit';
  end if;
  select * into rec from public.lesson_time_records where lesson_id=l1;
  if rec.credit_ms<>1800000 or rec.compensated_ms<>0 then raise exception '15/45 accounting wrong'; end if;
  if (select quantity_ms from public.lesson_package_ledger where lesson_id=l1 and entry_type='debit')<>900000 then raise exception '15/45 package debit wrong'; end if;
  perform private.fair_time_record((select l from public.lessons l where id=l2),'online');
  update public.lesson_time_records set actual_ms=3600000,finalized_at=clock_timestamp() where lesson_id=l2;
  perform public.complete_teacher_lesson(l2);
  select * into rec from public.lesson_time_records where lesson_id=l2;
  if rec.compensated_ms<>900000 or private.fair_time_balance(studio,sp,'voice')<>900000 then raise exception '60/45 compensation wrong'; end if;
  if (select quantity_ms from public.lesson_package_ledger where lesson_id=l2 and entry_type='debit')<>2700000 then raise exception '60/45 must debit planned 45 minutes'; end if;
  perform private.fair_time_record((select l from public.lessons l where id=l3),'online');
  update public.lesson_time_records set actual_ms=3600000,finalized_at=clock_timestamp() where lesson_id=l3;
  perform public.complete_teacher_lesson(l3);
  if private.fair_time_balance(studio,sp,'voice')<>0 then raise exception 'remaining credit wrong'; end if;
  if (select quantity_ms from public.lesson_package_ledger where lesson_id=l3 and entry_type='debit')<>2700000 then raise exception 'second 60/45 package debit wrong'; end if;
  -- With no make-up debt, the teacher's overrun is recorded as a bonus only.
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(l5,studio,sp,t,pkg2,'voice',now()-interval '8 hours',45,t);
  perform private.fair_time_record((select l from public.lessons l where id=l5),'online');
  update public.lesson_time_records set actual_ms=3000000,finalized_at=clock_timestamp() where lesson_id=l5;
  perform public.complete_teacher_lesson(l5);
  select * into rec from public.lesson_time_records where lesson_id=l5;
  if rec.compensated_ms<>0 or rec.bonus_ms<>300000 then raise exception 'overrun without debt must be bonus'; end if;
  if (select quantity_ms from public.lesson_package_ledger where lesson_id=l5 and entry_type='debit')<>2700000 then raise exception 'overrun bonus charged to package'; end if;
  -- Exactly five minutes early is charged as the full planned lesson, with no debt.
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(l6,studio,sp,t,pkg,'voice',now()-interval '7 hours',45,t);
  perform private.fair_time_record((select l from public.lessons l where id=l6),'online');
  update public.lesson_time_records set actual_ms=2400000,finalized_at=clock_timestamp() where lesson_id=l6;
  perform public.complete_teacher_lesson(l6);
  select * into rec from public.lesson_time_records where lesson_id=l6;
  if rec.credit_ms<>0 or (select quantity_ms from public.lesson_package_ledger where lesson_id=l6 and entry_type='debit')<>2700000 then raise exception 'five-minute grace boundary wrong'; end if;
  -- One second beyond the grace boundary is charged as actual time and creates make-up debt.
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(l7,studio,sp,t,pkg,'voice',now()-interval '6 hours',45,t);
  perform private.fair_time_record((select l from public.lessons l where id=l7),'online');
  update public.lesson_time_records set actual_ms=2399000,finalized_at=clock_timestamp() where lesson_id=l7;
  perform public.complete_teacher_lesson(l7);
  select * into rec from public.lesson_time_records where lesson_id=l7;
  if rec.credit_ms<>301000 or (select quantity_ms from public.lesson_package_ledger where lesson_id=l7 and entry_type='debit')<>2399000 then raise exception 'grace overrun boundary wrong'; end if;

  -- A separate compensation lesson pays down the debt carried from the previous package.
  if private.fair_time_balance(studio,sp,'voice')<>301000 then raise exception 'make-up debt did not carry to compensation lesson'; end if;
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,subject,starts_at,duration_minutes,delivery_mode,fair_time_compensation,created_by)
  values(l12,studio,sp,t,'voice',now()-interval '9 hours',30,'online',true,t);
  perform private.fair_time_record((select l from public.lessons l where id=l12),'online');
  update public.lesson_time_records set actual_ms=600000,finalized_at=clock_timestamp() where lesson_id=l12;
  perform public.complete_teacher_lesson(l12);
  select * into rec from public.lesson_time_records where lesson_id=l12;
  if rec.compensated_ms<>301000 or rec.bonus_ms<>299000 then
    raise exception 'compensation lesson did not repay debt before assigning remaining time as bonus';
  end if;
  if private.fair_time_balance(studio,sp,'voice')<>0 then raise exception 'compensation lesson did not clear outstanding debt'; end if;
  if exists(select 1 from public.lesson_package_ledger where lesson_id=l12 and entry_type='debit') then
    raise exception 'compensation lesson created package debit';
  end if;

  -- A tracked lesson cannot be edited; cancelling it releases time and never creates a debit.
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(l8,studio,sp,t,pkg,'voice',now()-interval '5 hours',45,t);
  perform private.fair_time_record((select l from public.lessons l where id=l8),'online');
  begin
    update public.lessons set duration_minutes=60 where id=l8;
    raise exception 'tracked lesson duration change was accepted';
  exception when check_violation then
    if sqlerrm<>'FAIR_TIME_LESSON_ALREADY_TRACKED' then raise; end if;
  end;
  update public.lessons set status='cancelled',cancellation_reason='Fair Time regression' where id=l8;
  if (select state from public.lesson_time_records where lesson_id=l8)<>'cancelled' then
    raise exception 'cancelled tracked lesson did not become cancelled';
  end if;
  if exists(select 1 from public.lesson_package_ledger where lesson_id=l8 and entry_type='debit') then
    raise exception 'cancelled lesson created a package debit';
  end if;

  -- Reservations cannot exceed purchased time; cancellation releases a reservation.
  insert into public.lesson_packages(id,studio_id,student_profile_id,subject,duration_minutes,total_lessons,payment_status,purchased_at,created_by)
  values(pkg3,studio,sp,'voice',30,2,'paid',now(),t);
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(l9,studio,sp,t,pkg3,'voice',now()+interval '1 day',30,t),
        (l10,studio,sp,t,pkg3,'voice',now()+interval '2 days',30,t);
  begin
    insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
    values(l11,studio,sp,t,pkg3,'voice',now()+interval '3 days',30,t);
    raise exception 'package allowed reservations above purchased minutes';
  exception when check_violation then
    if sqlerrm<>'PACKAGE_TIME_BALANCE_INSUFFICIENT' then raise; end if;
  end;
  update public.lessons set status='cancelled',cancellation_reason='Release reservation' where id=l10;
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(l11,studio,sp,t,pkg3,'voice',now()+interval '3 days',30,t);
  if (select count(*) from public.lessons where package_id=pkg3 and status='scheduled')<>2 then
    raise exception 'cancellation did not release the package reservation';
  end if;

  -- Separate physical confirmation must match both independent roles.
  insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,subject,starts_at,duration_minutes,delivery_mode,created_by)
  values(l4,studio,sp,t,'voice',now()-interval '4 hours',30,'in_person',t);
  result:=public.fair_time_confirm_physical(l4,20);
  if (result->>'matched')::boolean then raise exception 'one-sided confirmation accepted'; end if;
  perform set_config('request.jwt.claim.sub',s::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',s,'role','authenticated')::text,true);
  result:=public.fair_time_confirm_physical(l4,20);
  if not (result->>'matched')::boolean then raise exception 'matching physical confirmation failed'; end if;
  perform set_config('request.jwt.claim.sub',t::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',t,'role','authenticated')::text,true);
  perform public.complete_teacher_lesson(l4);
  select * into rec from public.lesson_time_records where lesson_id=l4;
  if rec.state<>'settled' or rec.actual_ms<>1200000 then raise exception 'matched in-person lesson did not settle correctly'; end if;
  if exists(select 1 from public.lesson_package_ledger where lesson_id=l4 and entry_type='debit') then
    raise exception 'unpackaged in-person lesson created package debit';
  end if;
end $test$;
select 'Fair Time database regression passed' as result;
rollback;
