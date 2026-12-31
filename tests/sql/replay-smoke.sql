\set ON_ERROR_STOP on
-- Disposable local database only. All fixtures and checks are rolled back.
begin;
do $checks$
declare t text;
begin
  foreach t in array array['classroom_material_assignments','classroom_materials','classroom_messages','lesson_history','lesson_package_ledger','lesson_packages','lesson_workspace_strokes','lessons','notification_preferences','profiles','student_notifications','student_private_notes','student_profiles','studio_members','studios']
  loop
    if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then
      raise exception 'Missing RLS table: %', t;
    end if;
    if has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'Anonymous table privileges: %', t;
    end if;
    if has_table_privilege('authenticated','public.'||t,'TRUNCATE') then
      raise exception 'Unexpected truncate grant: %', t;
    end if;
  end loop;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='student_profiles' and column_name='teacher_notes') then raise exception 'Legacy teacher notes column still exists'; end if;
  if not exists(select 1 from pg_class where oid='private.studio_invitations'::regclass and relrowsecurity) then raise exception 'Invitation table missing RLS'; end if;
  if not exists(select 1 from storage.buckets where id='classroom-materials' and not public) then raise exception 'Missing private materials bucket'; end if;
  if not exists(select 1 from pg_event_trigger where evtfoid=to_regprocedure('public.rls_auto_enable()') and evtenabled <> 'D') then raise exception 'Missing automatic RLS event trigger'; end if;
  if has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE') or has_function_privilege('anon','public.rls_auto_enable()','EXECUTE') then raise exception 'RLS event helper executable by API roles'; end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='lessons' and column_name='teacher_note') then raise exception 'Legacy public teacher note column still exists'; end if;
  if has_column_privilege('authenticated','public.classroom_messages','body','UPDATE') or not has_column_privilege('authenticated','public.classroom_messages','read_at','UPDATE') then raise exception 'Incorrect message grants'; end if;
  if has_function_privilege('authenticated','public.get_student_invitation_details(text)','EXECUTE') or not has_function_privilege('service_role','public.get_student_invitation_details(text)','EXECUTE') then raise exception 'Incorrect invitation RPC grants'; end if;
end
$checks$;
-- Synthetic, non-routable identities; no real users or secrets.
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000001','teacher-a@example.invalid','{"display_name":"Replay Teacher A"}'),
 ('00000000-0000-4000-8000-000000000002','teacher-b@example.invalid','{"display_name":"Replay Teacher B"}'),
 ('00000000-0000-4000-8000-000000000003','student@example.invalid','{"display_name":"Replay Student"}');
insert into public.studios(id,name,created_by) values
 ('00000000-0000-4000-8000-000000000011','Replay studio A','00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000012','Replay studio B','00000000-0000-4000-8000-000000000002');
insert into public.studio_members(id,studio_id,user_id,role,status,invited_by) values
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','owner','active',null),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000002','owner','active',null);
-- Owner AFTER triggers create a trial subscription before the invitation is created.
insert into private.studio_invitations
  (studio_id,invited_email,role,token_hash,invited_by,expires_at,subjects,lesson_duration_minutes)
values
  ('00000000-0000-4000-8000-000000000011','student@example.invalid','student',
   extensions.digest(repeat('a',64),'sha256'),
   '00000000-0000-4000-8000-000000000001',
   now()+interval '7 days',array['voice'],45);
-- Simulate Supabase Auth confirming the email. The auth.users trigger must
-- accept the one pending invitation and provision the student automatically.
update auth.users
set email_confirmed_at=now()
where id='00000000-0000-4000-8000-000000000003';

do $invitation_confirmation$
begin
  if not exists (
    select 1 from private.studio_invitations
    where invited_email='student@example.invalid'
      and accepted_at is not null
      and accepted_by='00000000-0000-4000-8000-000000000003'
  ) then
    raise exception 'Email confirmation did not auto-accept the pending student invitation';
  end if;
  if not exists (
    select 1 from public.studio_members
    where studio_id='00000000-0000-4000-8000-000000000011'
      and user_id='00000000-0000-4000-8000-000000000003'
      and role='student'
      and status='active'
  ) then
    raise exception 'Email confirmation did not create an active student membership';
  end if;
  if not exists (
    select 1 from public.student_profiles
    where studio_id='00000000-0000-4000-8000-000000000011'
      and email='student@example.invalid'
      and preferred_name='Replay Student'
      and subjects=array['voice']::text[]
      and default_lesson_duration_minutes=45
  ) then
    raise exception 'Email confirmation did not create the invited student profile';
  end if;
end
$invitation_confirmation$;

-- Keep the generated profile ID in a transaction-local setting for later fixtures.
select set_config(
  'test.replay.student_profile',
  (select id::text from public.student_profiles where email='student@example.invalid'),
  true
);
insert into public.student_private_notes(student_profile_id,studio_id,note,created_by) values
 (current_setting('test.replay.student_profile')::uuid,'00000000-0000-4000-8000-000000000011','Synthetic private note','00000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
do $teacher$
declare
  a constant uuid := '00000000-0000-4000-8000-000000000001';
  studio constant uuid := '00000000-0000-4000-8000-000000000011';
  student constant uuid := current_setting('test.replay.student_profile')::uuid;
  pkg uuid; lesson uuid; result jsonb;
begin
  if not exists(select 1 from public.student_profiles where id=student) then raise exception 'Teacher cannot see own student'; end if;
  if not exists(select 1 from public.student_private_notes where student_profile_id=student) then raise exception 'Teacher cannot see own private note'; end if;
  insert into public.lesson_packages(studio_id,student_profile_id,subject,duration_minutes,total_lessons,payment_status,purchased_at,created_by)
  values(studio,student,'voice',45,1,'paid',now()-interval '3 days',a) returning id into pkg;
  begin
    insert into public.lessons(studio_id,student_profile_id,teacher_user_id,subject,starts_at,duration_minutes,status,created_by)
    values(studio,student,a,'voice',now()+interval '1 day',45,'completed',a);
    raise exception 'Completed insert incorrectly allowed';
  exception when check_violation or insufficient_privilege then null;
  end;
  insert into public.lessons(studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,created_by)
  values(studio,student,a,pkg,'voice',now()-interval '1 day',45,a) returning id into lesson;
  -- A package lesson without a verified/finalized Fair Time record must not complete
  -- or debit its package. The dedicated Fair Time regression covers the verified path.
  begin
    perform public.complete_teacher_lesson(lesson);
    raise exception 'Unverified package lesson completion incorrectly allowed';
  exception when check_violation then
    if sqlerrm not in ('PACKAGE_TIME_NOT_VERIFIED','PACKAGE_TIME_NOT_FINALIZED') then
      raise;
    end if;
  end;
  if exists(select 1 from public.lesson_package_ledger where lesson_id=lesson and entry_type='debit') then
    raise exception 'Unverified lesson unexpectedly debited package';
  end if;
  if not exists(select 1 from public.lesson_packages where id=pkg and status='active') then
    raise exception 'Package changed after rejected unverified completion';
  end if;
  insert into public.lessons(studio_id,student_profile_id,teacher_user_id,subject,starts_at,duration_minutes,created_by)
  values(studio,student,a,'voice',now()+interval '1 day',45,a) returning id into lesson;
  update public.lessons set starts_at=now()+interval '2 days' where id=lesson;
  update public.lessons set status='cancelled',cancellation_reason='Replay test' where id=lesson;
end
$teacher$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
do $other$
begin
  if exists(select 1 from public.student_profiles) or exists(select 1 from public.lessons) or exists(select 1 from public.lesson_packages) or exists(select 1 from public.student_private_notes) then raise exception 'Cross-tenant data leak'; end if;
end
$other$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
do $student$
begin
  if (select count(*) from public.student_profiles) <> 1 then raise exception 'Student cannot see own profile'; end if;
  if (select count(*) from public.lessons) <> 2 then raise exception 'Student cannot see own lessons'; end if;
  if exists(select 1 from public.student_private_notes) then raise exception 'Private note leaked'; end if;
  if (select count(*) from public.student_notifications) <> 2 then raise exception 'Reschedule/cancel notifications missing'; end if;
end
$student$;
reset role;
rollback;
select 'Replay smoke checks passed; test data rolled back' as result;
