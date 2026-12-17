begin;
do $$ begin if (select count(*) from auth.users)<2 then raise exception 'Need two accounts for test'; end if;end $$;
select set_config('test.onboarding_a',(select id::text from auth.users order by id limit 1),true);
select set_config('test.onboarding_b',(select id::text from auth.users order by id offset 1 limit 1),true);
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('test.onboarding_a'),true);
insert into public.classroom_onboarding_progress(user_id,tour_id,status,step) values(auth.uid(),'teacher-v1','in_progress',2)
on conflict(user_id,tour_id) do update set status=excluded.status,step=excluded.step;
do $$ begin 
 if not exists(select 1 from public.classroom_onboarding_progress where user_id=auth.uid() and tour_id='teacher-v1' and step=2) then raise exception 'Own progress missing'; end if;
 begin insert into public.classroom_onboarding_progress(user_id,tour_id,status,step) values(current_setting('test.onboarding_b')::uuid,'teacher-v1','completed',7); raise exception 'Cross account insert allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('test.onboarding_b'),true);
do $$ begin
 if exists(select 1 from public.classroom_onboarding_progress where user_id=current_setting('test.onboarding_a')::uuid) then raise exception 'Cross account read allowed'; end if;
 update public.classroom_onboarding_progress set step=7 where user_id=current_setting('test.onboarding_a')::uuid; if found then raise exception 'Cross account update allowed';end if;
end $$;
rollback;