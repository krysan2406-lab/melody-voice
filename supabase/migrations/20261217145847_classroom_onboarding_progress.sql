-- Per-account guide progress; no access to classroom records is granted.
create table public.classroom_onboarding_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  tour_id text not null check (tour_id in ('teacher-v1','student-v1','room-teacher-v1','room-student-v1')),
  step smallint not null default 0 check (step between 0 and 7),
  status text not null default 'in_progress' check (status in ('in_progress','completed','skipped')),
  primary key (user_id,tour_id),
  check (step <= case tour_id when 'teacher-v1' then 7 when 'student-v1' then 5 when 'room-teacher-v1' then 4 else 2 end)
);
alter table public.classroom_onboarding_progress enable row level security;
revoke all on public.classroom_onboarding_progress from public,anon,authenticated;
grant select,insert,update on public.classroom_onboarding_progress to authenticated;
create policy onboarding_select_own on public.classroom_onboarding_progress for select to authenticated using ((select auth.uid())=user_id);
create policy onboarding_insert_own on public.classroom_onboarding_progress for insert to authenticated with check ((select auth.uid())=user_id);
create policy onboarding_update_own on public.classroom_onboarding_progress for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
