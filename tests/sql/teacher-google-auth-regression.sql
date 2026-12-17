-- Run in a disposable transaction: no test users or studios are retained.
begin;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
('e1700000-0000-4000-8000-000000000001','teacher-oauth-regression@example.invalid',now(),'{"full_name":"OAuth Regression"}'),
('e1700000-0000-4000-8000-000000000002','active-student-regression@example.invalid',now(),'{}'),
('e1700000-0000-4000-8000-000000000003','archived-student-regression@example.invalid',now(),'{}'),
('e1700000-0000-4000-8000-000000000004','unverified-regression@example.invalid',null,'{}');
set local role authenticated;
select set_config('request.jwt.claim.sub','e1700000-0000-4000-8000-000000000001',true);
do $$
declare first_id uuid; second_id uuid;
begin
  first_id := public.complete_classroom_teacher_setup(array['voice'],45,'no');
  second_id := public.complete_classroom_teacher_setup(array['piano'],60,'uk');
  if first_id is null or first_id is distinct from second_id then
    raise exception 'Teacher setup is not idempotent';
  end if;
  if (select count(*) from public.studio_members where user_id=auth.uid()) <> 1 then
    raise exception 'Teacher membership count is not one';
  end if;
  begin
    perform public.create_classroom_studio('Duplicate', 'Europe/Oslo');
    raise exception 'Legacy duplicate creation was allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.studio_members(studio_id,user_id,role,status,archived_at)
select id,'e1700000-0000-4000-8000-000000000002'::uuid,'student','active',null::timestamptz from public.studios where created_by='e1700000-0000-4000-8000-000000000001'
union all
select id,'e1700000-0000-4000-8000-000000000003'::uuid,'student','suspended',now() from public.studios where created_by='e1700000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare test_id uuid;
begin
  foreach test_id in array array['e1700000-0000-4000-8000-000000000002'::uuid,'e1700000-0000-4000-8000-000000000003'::uuid,'e1700000-0000-4000-8000-000000000004'::uuid] loop
    perform set_config('request.jwt.claim.sub',test_id::text,true);
    if test_id <> 'e1700000-0000-4000-8000-000000000004'::uuid and (select count(*) from public.studio_members where user_id=auth.uid()) <> 1 then
      raise exception 'Own membership is not visible to authenticated student';
    end if;
    begin
      perform public.complete_classroom_teacher_setup(array['voice'],45,'ru');
      raise exception 'Unauthorized teacher setup allowed for %',test_id;
    exception when insufficient_privilege then null; end;
    begin
      perform public.create_classroom_studio('Forbidden', 'Europe/Oslo');
      raise exception 'Unauthorized legacy setup allowed for %',test_id;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
rollback;
