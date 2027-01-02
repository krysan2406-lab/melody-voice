begin;
-- Isolated synthetic studio; any changes are rolled back.
select set_config('test.archive.teacher', gen_random_uuid()::text, true),
       set_config('test.archive.student', gen_random_uuid()::text, true),
       set_config('test.archive.studio', gen_random_uuid()::text,true),
       set_config('test.archive.profile', gen_random_uuid()::text,true),
       set_config('test.archive.member', gen_random_uuid()::text,true),
       set_config('test.archive.account', gen_random_uuid()::text,true),
       set_config('test.archive.completed_lesson', gen_random_uuid()::text,true),
       set_config('test.archive.stripe_package', gen_random_uuid()::text,true);
insert into auth.users(id,email,raw_user_meta_data) values
 (current_setting('test.archive.teacher')::uuid, current_setting('test.archive.teacher')||'@example.invalid','{"display_name":"Archive fixture teacher"}'),
 (current_setting('test.archive.student')::uuid, current_setting('test.archive.student')||'@example.invalid','{"display_name":"Archive fixture student"}');
select set_config('request.jwt.claim.sub',current_setting('test.archive.teacher'),true);
insert into public.studios(id,name,created_by) values (current_setting('test.archive.studio')::uuid,'Archive regression fixture',auth.uid());
insert into public.studio_members(studio_id,user_id,role,status) values (current_setting('test.archive.studio')::uuid,auth.uid(),'owner','active');
insert into public.studio_members(id,studio_id,user_id,role,status) values(current_setting('test.archive.member')::uuid,current_setting('test.archive.studio')::uuid,current_setting('test.archive.student')::uuid,'student','active');
insert into public.student_profiles(id,studio_id,studio_member_id,preferred_name,email) values(current_setting('test.archive.profile')::uuid,current_setting('test.archive.studio')::uuid,current_setting('test.archive.member')::uuid,'Archive test',current_setting('test.archive.student')||'@example.invalid');
insert into public.lesson_packages(studio_id,student_profile_id,subject,duration_minutes,total_lessons,payment_status,price_amount,purchased_at,created_by) values(current_setting('test.archive.studio')::uuid,current_setting('test.archive.profile')::uuid,'voice',30,4,'paid',1200,now(),auth.uid());
-- Stripe-originated packages are created by trusted server context and begin unpaid.
select set_config('request.jwt.claim','{"role":"service_role"}',true);
insert into public.lesson_packages(id,studio_id,student_profile_id,subject,duration_minutes,total_lessons,payment_status,price_amount,currency,payment_source,purchased_at,created_by)
values(current_setting('test.archive.stripe_package')::uuid,current_setting('test.archive.studio')::uuid,current_setting('test.archive.profile')::uuid,'voice',30,4,'unpaid',1200,'NOK','stripe',null,auth.uid());
select set_config('request.jwt.claim','{"role":"authenticated"}',true);
insert into public.teacher_payment_accounts(id,studio_id,stripe_account_id,charges_enabled,onboarding_status)
values(current_setting('test.archive.account')::uuid,current_setting('test.archive.studio')::uuid,'acct_archive_'||replace(current_setting('test.archive.studio'),'-',''),true,'enabled');
insert into public.lesson_payment_orders(studio_id,student_profile_id,lesson_package_id,teacher_payment_account_id,
  stripe_account_id,idempotency_key,status,amount_minor,currency,application_fee_minor,refunded_minor,payment_method_type,paid_at)
select current_setting('test.archive.studio')::uuid,current_setting('test.archive.profile')::uuid,lp.id,
  current_setting('test.archive.account')::uuid,'acct_archive_'||replace(current_setting('test.archive.studio'),'-',''),
  'archive-regression-'||current_setting('test.archive.profile'),'pending',120000,'NOK',0,0,'card',null
from public.lesson_packages lp where lp.id=current_setting('test.archive.stripe_package')::uuid;
insert into public.lessons(studio_id,student_profile_id,teacher_user_id,created_by,subject,duration_minutes,starts_at)
values(current_setting('test.archive.studio')::uuid,current_setting('test.archive.profile')::uuid,auth.uid(),auth.uid(),'voice',30,now()+interval '30 days');
-- A completed, package-backed lesson exercises the real accounting RPC and history triggers.
insert into public.lessons(id,studio_id,student_profile_id,teacher_user_id,package_id,created_by,subject,duration_minutes,starts_at)
select current_setting('test.archive.completed_lesson')::uuid,lp.studio_id,lp.student_profile_id,auth.uid(),lp.id,auth.uid(),'voice',30,now()-interval '1 day'
from public.lesson_packages lp where lp.student_profile_id=current_setting('test.archive.profile')::uuid and lp.payment_source='manual';
insert into public.lesson_time_records(lesson_id,studio_id,student_profile_id,package_id,subject,planned_ms,actual_ms,source,state,finalized_at)
select current_setting('test.archive.completed_lesson')::uuid,lp.studio_id,lp.student_profile_id,lp.id,'voice',1800000,1800000,'online','tracking',now()
from public.lesson_packages lp where lp.student_profile_id=current_setting('test.archive.profile')::uuid and lp.payment_source='manual';
insert into public.classroom_materials(studio_id,uploaded_by,uploader_role,title,resource_type,external_url,is_published,share_with_all) values(current_setting('test.archive.studio')::uuid,auth.uid(),'teacher','Archive material','link','https://example.invalid/archive',true,true);
set local role authenticated;
do $$
declare
  p uuid:=current_setting('test.archive.profile')::uuid;
  r jsonb;
  original_name text;
  manual_payment_id uuid;
  completion jsonb;
begin
  -- Students may read their own profile, but cannot edit staff-managed personal data.
  perform set_config('request.jwt.claim.sub',current_setting('test.archive.student'),true);
  update public.student_profiles set preferred_name='Student tampering attempt', phone='99999999'
    where id=p;
  if found then raise exception 'student changed staff-managed profile fields'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.archive.teacher'),true);
  update public.student_profiles set preferred_name='Teacher approved update'
    where id=p;
  if not found then raise exception 'staff profile update blocked'; end if;
  -- Before settlement, both the future reservation and historical fixture are scheduled.
  r:=public.manage_student_archive(p,'inspect');
  if (r->>'scheduled')::int<>2 or (r->>'future')::int<>1 or (r->>'unused_paid')::int<>4 then raise exception 'initial preview incorrect'; end if;

  -- An authenticated student may read their active profile but cannot change
  -- staff-managed personal fields through a direct PostgREST UPDATE.
  perform set_config('request.jwt.claim.sub',current_setting('test.archive.student'),true);
  update public.student_profiles set preferred_name='Unauthorized change', phone='99999999',
    parent_contact='Unauthorized contact', email='changed@example.invalid'
    where id=p;
  if not exists(select 1 from public.student_profiles where id=p and preferred_name='Teacher approved update'
      and phone is null and parent_contact is null
      and email=current_setting('test.archive.student')||'@example.invalid') then
    raise exception 'student changed staff-managed personal data';
  end if;

  select display_name into original_name from public.profiles where user_id=auth.uid();
  begin
    update public.profiles set display_name='Unauthorized student name',
      avatar_path=current_setting('test.archive.teacher')||'/forged.jpg'
      where user_id=auth.uid();
    raise exception 'student changed shared profile identity fields';
  exception when insufficient_privilege then
    null;
  end;
  if not exists(select 1 from public.profiles where user_id=auth.uid()
      and display_name is not distinct from original_name and avatar_path is null) then
    raise exception 'student profile identity fields changed despite trigger';
  end if;

  perform set_config('request.jwt.claim.sub',current_setting('test.archive.teacher'),true);
  update public.profiles set display_name='Archive teacher profile saved' where user_id=auth.uid();
  if not exists(select 1 from public.profiles where user_id=auth.uid()
      and display_name='Archive teacher profile saved') then
    raise exception 'teacher profile update was blocked';
  end if;
  begin
    update public.profiles set avatar_path=current_setting('test.archive.student')||'/forged.jpg'
      where user_id=auth.uid();
    raise exception 'teacher referenced another user avatar';
  exception when insufficient_privilege then
    null;
  end;

  -- Create one staff-entered payment and then complete the historical lesson via the production RPC.
  insert into public.teacher_payment_log_acceptances(studio_id,user_id,terms_version)
    values(current_setting('test.archive.studio')::uuid,auth.uid(),'draft-2026-12-18-v1');
  insert into public.teacher_payment_records(studio_id,student_profile_id,amount,currency,received_on,payment_method,note)
    values(current_setting('test.archive.studio')::uuid,p,1200,'NOK',current_date,'bank_transfer','Archive regression fixture')
    returning id into manual_payment_id;
  perform set_config('test.archive.manual_payment',manual_payment_id::text,true);
  completion:=public.complete_teacher_lesson(current_setting('test.archive.completed_lesson')::uuid);
  if completion->>'status'<>'completed' or (completion->>'billable_ms')::bigint<>1800000 then
    raise exception 'completed lesson accounting RPC failed';
  end if;
  r:=public.manage_student_archive(p,'inspect');
  if (r->>'scheduled')::int<>1 or (r->>'future')::int<>1 or (r->>'unused_paid')::int<>3 then
    raise exception 'preview incorrect after completed lesson accounting';
  end if;
  begin perform public.manage_student_archive(p,'archive',true); raise exception 'future not blocked'; exception when check_violation then if sqlerrm<>'ARCHIVE_SCHEDULED_LESSONS' then raise; end if; end;
end $$;
reset role;
update public.lessons set status='cancelled' where studio_id=current_setting('test.archive.studio')::uuid and status='scheduled';
set local role authenticated;
do $$
declare p uuid:=current_setting('test.archive.profile')::uuid; r jsonb;
begin
  begin perform public.manage_student_archive(p,'archive',false); raise exception 'unused warning bypass'; exception when check_violation then if sqlerrm<>'ARCHIVE_UNUSED_LESSONS' then raise; end if; end;
  r:=public.manage_student_archive(p,'archive',true);
  if r->>'status'<>'suspended' then raise exception 'archive failed'; end if;
  if not exists(select 1 from public.student_profiles where id=p) then raise exception 'staff profile hidden'; end if;
  if (select sum(price_amount) from public.lesson_packages where student_profile_id=p and payment_source='manual')<>1200
    or not exists(select 1 from public.lesson_packages where student_profile_id=p
      and payment_status='paid' and purchased_at is not null and payment_source='manual')
    or not exists(select 1 from public.lesson_packages where student_profile_id=p
      and payment_status='unpaid' and payment_source='stripe' and id=current_setting('test.archive.stripe_package')::uuid) then
    raise exception 'package purchase/payment history lost';
  end if;
  if (select count(*) from public.lessons where student_profile_id=p)<>2
    or not exists(select 1 from public.lessons where student_profile_id=p and status='completed' and id=current_setting('test.archive.completed_lesson')::uuid)
    or not exists(select 1 from public.lessons where student_profile_id=p and status='cancelled') then
    raise exception 'completed/cancelled lesson history lost';
  end if;
  if not exists(select 1 from public.lesson_time_records where student_profile_id=p and lesson_id=current_setting('test.archive.completed_lesson')::uuid and state='settled' and actual_ms=1800000) then
    raise exception 'verified lesson time record lost';
  end if;
  if not exists(select 1 from public.lesson_package_ledger where package_id in (select id from public.lesson_packages where student_profile_id=p) and lesson_id=current_setting('test.archive.completed_lesson')::uuid and entry_type='debit' and quantity_ms=1800000) then
    raise exception 'package ledger debit history lost';
  end if;
  if not exists(select 1 from public.lesson_history where student_profile_id=p and lesson_id=current_setting('test.archive.completed_lesson')::uuid and event_type='completed')
    or not exists(select 1 from public.lesson_history where student_profile_id=p and event_type='cancelled') then
    raise exception 'lesson event history lost';
  end if;
  if not exists(select 1 from public.teacher_payment_records where id=current_setting('test.archive.manual_payment')::uuid and student_profile_id=p and amount=1200) then
    raise exception 'teacher payment log history lost';
  end if;
  if not exists(select 1 from public.lesson_payment_orders where student_profile_id=p and status='pending' and amount_minor=120000) then
    raise exception 'payment order history lost';
  end if;
  if not exists(select 1 from public.classroom_materials where studio_id=current_setting('test.archive.studio')::uuid) then raise exception 'material lost'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.archive.student'),true);
  if exists(select 1 from public.student_profiles where id=p)
    or exists(select 1 from public.lesson_packages where student_profile_id=p)
    or exists(select 1 from public.lessons where student_profile_id=p)
    or exists(select 1 from public.lesson_payment_orders where student_profile_id=p)
    or exists(select 1 from public.lesson_package_ledger where studio_id=current_setting('test.archive.studio')::uuid)
    or exists(select 1 from public.lesson_time_records where student_profile_id=p)
    or exists(select 1 from public.lesson_history where student_profile_id=p)
    or exists(select 1 from public.teacher_payment_records where id=current_setting('test.archive.manual_payment')::uuid)
    or exists(select 1 from public.classroom_materials where studio_id=current_setting('test.archive.studio')::uuid) then
    raise exception 'archived student still has data access';
  end if;
  begin perform public.manage_student_archive(p,'restore'); raise exception 'student restored self'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.archive.teacher'),true);
  r:=public.manage_student_archive(p,'restore');
  if r->>'status'<>'active' then raise exception 'restore failed'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('test.archive.student'),true);
  if not exists(select 1 from public.student_profiles where id=p)
    or not exists(select 1 from public.lesson_packages where student_profile_id=p and price_amount=1200 and payment_source='manual')
    or not exists(select 1 from public.lesson_packages where student_profile_id=p and id=current_setting('test.archive.stripe_package')::uuid and payment_source='stripe' and payment_status='unpaid')
    or not exists(select 1 from public.lesson_payment_orders where student_profile_id=p and status='pending' and amount_minor=120000)
    or not exists(select 1 from public.lesson_package_ledger where lesson_id=current_setting('test.archive.completed_lesson')::uuid and entry_type='debit' and quantity_ms=1800000)
    or not exists(select 1 from public.lesson_time_records where lesson_id=current_setting('test.archive.completed_lesson')::uuid and state='settled' and actual_ms=1800000)
    or not exists(select 1 from public.lesson_history where lesson_id=current_setting('test.archive.completed_lesson')::uuid and event_type='completed') then
    raise exception 'restore lost prior data';
  end if;
  if not exists(select 1 from public.classroom_materials where studio_id=current_setting('test.archive.studio')::uuid) then raise exception 'restore lost material'; end if;
end $$;
reset role;
do $$
begin
  if not exists(select 1 from public.teacher_payment_record_events where record_id=current_setting('test.archive.manual_payment')::uuid and operation='INSERT') then
    raise exception 'teacher payment audit event lost after archive/restore';
  end if;
end $$;
rollback;
select 'archive regression: passed (rolled back)' as result;
