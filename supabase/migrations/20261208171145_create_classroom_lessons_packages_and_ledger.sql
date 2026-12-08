create extension if not exists btree_gist with schema extensions;

create table public.lesson_packages (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  student_profile_id uuid not null references public.student_profiles(id) on delete restrict,
  subject text not null check (subject in ('voice', 'piano')),
  duration_minutes integer not null check (duration_minutes in (30, 45, 60)),
  total_lessons integer not null check (total_lessons between 1 and 100),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'refunded')),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  price_amount numeric(10,2) null check (price_amount is null or price_amount >= 0),
  currency text not null default 'NOK' check (currency in ('NOK', 'EUR', 'USD')),
  purchased_at timestamptz null,
  expires_at timestamptz null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lesson_packages_expiry_check check (expires_at is null or purchased_at is null or expires_at > purchased_at)
);
create index lesson_packages_studio_student_idx on public.lesson_packages (studio_id, student_profile_id, created_at desc);
create index lesson_packages_active_idx on public.lesson_packages (studio_id, status, payment_status);
alter table public.lesson_packages enable row level security;
revoke all on public.lesson_packages from anon, public;
grant select, insert, update on public.lesson_packages to authenticated;

create policy lesson_packages_select_staff_or_student on public.lesson_packages
for select to authenticated
using (
  (select private.is_studio_staff(studio_id))
  or exists (
    select 1 from public.student_profiles sp
    join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
    where sp.id = lesson_packages.student_profile_id and sp.studio_id = lesson_packages.studio_id
      and sm.user_id = (select auth.uid()) and sm.role = 'student' and sm.status = 'active'
  )
);
create policy lesson_packages_insert_staff on public.lesson_packages
for insert to authenticated
with check ((select private.is_studio_staff(studio_id)) and created_by = (select auth.uid()));
create policy lesson_packages_update_staff on public.lesson_packages
for update to authenticated
using ((select private.is_studio_staff(studio_id)))
with check ((select private.is_studio_staff(studio_id)) and created_by = (select auth.uid()));

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  student_profile_id uuid not null references public.student_profiles(id) on delete restrict,
  teacher_user_id uuid not null references auth.users(id) on delete restrict,
  package_id uuid null references public.lesson_packages(id) on delete restrict,
  subject text not null check (subject in ('voice', 'piano')),
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes in (30, 45, 60)),
  delivery_mode text not null default 'online' check (delivery_mode = 'online'),
  topic text not null default '',
  teacher_note text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  cancelled_at timestamptz null,
  cancelled_by uuid null references auth.users(id) on delete set null,
  cancellation_reason text not null default '',
  completed_at timestamptz null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lessons_studio_starts_at_idx on public.lessons (studio_id, starts_at);
create index lessons_student_starts_at_idx on public.lessons (student_profile_id, starts_at);
create index lessons_teacher_starts_at_idx on public.lessons (teacher_user_id, starts_at);
create index lessons_package_idx on public.lessons (package_id) where package_id is not null;

alter table public.lessons add constraint lessons_teacher_no_overlap
exclude using gist (
  teacher_user_id with =,
  tsrange(
    starts_at at time zone 'UTC',
    (starts_at at time zone 'UTC') + make_interval(mins => duration_minutes),
    '[)'
  ) with &&
) where (status in ('scheduled', 'completed'));

alter table public.lessons add constraint lessons_student_no_overlap
exclude using gist (
  student_profile_id with =,
  tsrange(
    starts_at at time zone 'UTC',
    (starts_at at time zone 'UTC') + make_interval(mins => duration_minutes),
    '[)'
  ) with &&
) where (status in ('scheduled', 'completed'));

alter table public.lessons enable row level security;
revoke all on public.lessons from anon, public;
grant select, insert, update on public.lessons to authenticated;

create policy lessons_select_staff_or_student on public.lessons
for select to authenticated
using (
  (select private.is_studio_staff(studio_id))
  or exists (
    select 1 from public.student_profiles sp
    join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
    where sp.id = lessons.student_profile_id and sp.studio_id = lessons.studio_id
      and sm.user_id = (select auth.uid()) and sm.role = 'student' and sm.status = 'active'
  )
);
create policy lessons_insert_staff on public.lessons
for insert to authenticated
with check (
  (select private.is_studio_staff(studio_id))
  and teacher_user_id = (select auth.uid())
  and created_by = (select auth.uid())
);
create policy lessons_update_staff on public.lessons
for update to authenticated
using ((select private.is_studio_staff(studio_id)) and teacher_user_id = (select auth.uid()) and status = 'scheduled')
with check ((select private.is_studio_staff(studio_id)) and teacher_user_id = (select auth.uid()) and created_by = (select auth.uid()));

create table public.lesson_package_ledger (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  package_id uuid not null references public.lesson_packages(id) on delete restrict,
  lesson_id uuid not null references public.lessons(id) on delete restrict,
  entry_type text not null check (entry_type in ('debit', 'credit')),
  quantity integer not null default 1 check (quantity > 0),
  note text not null default '',
  idempotency_key text not null unique,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint lesson_package_ledger_one_entry_per_type unique (lesson_id, entry_type)
);
create index lesson_package_ledger_package_idx on public.lesson_package_ledger (package_id, created_at);
create index lesson_package_ledger_studio_idx on public.lesson_package_ledger (studio_id, created_at desc);
alter table public.lesson_package_ledger enable row level security;
revoke all on public.lesson_package_ledger from anon, public;
grant select on public.lesson_package_ledger to authenticated;

create policy lesson_package_ledger_select_staff_or_student on public.lesson_package_ledger
for select to authenticated
using (
  (select private.is_studio_staff(studio_id))
  or exists (
    select 1 from public.lesson_packages lp
    join public.student_profiles sp on sp.id = lp.student_profile_id
    join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
    where lp.id = lesson_package_ledger.package_id and sm.user_id = (select auth.uid())
      and sm.role = 'student' and sm.status = 'active'
  )
);

create table public.lesson_history (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  lesson_id uuid not null references public.lessons(id) on delete restrict,
  student_profile_id uuid not null references public.student_profiles(id) on delete restrict,
  actor_user_id uuid null references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('scheduled', 'updated', 'rescheduled', 'cancelled', 'completed')),
  previous_values jsonb null,
  new_values jsonb null,
  created_at timestamptz not null default now()
);
create index lesson_history_lesson_created_idx on public.lesson_history (lesson_id, created_at desc);
create index lesson_history_studio_created_idx on public.lesson_history (studio_id, created_at desc);
alter table public.lesson_history enable row level security;
revoke all on public.lesson_history from anon, public;
grant select on public.lesson_history to authenticated;

create policy lesson_history_select_staff_or_student on public.lesson_history
for select to authenticated
using (
  (select private.is_studio_staff(studio_id))
  or exists (
    select 1 from public.student_profiles sp
    join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
    where sp.id = lesson_history.student_profile_id and sm.user_id = (select auth.uid())
      and sm.role = 'student' and sm.status = 'active'
  )
);

create or replace function private.set_classroom_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger lesson_packages_set_updated_at before update on public.lesson_packages
for each row execute function private.set_classroom_updated_at();
create trigger lessons_set_updated_at before update on public.lessons
for each row execute function private.set_classroom_updated_at();

create or replace function private.validate_lesson_package()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_used integer;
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
    if new.studio_id <> old.studio_id or new.student_profile_id <> old.student_profile_id or new.created_by <> old.created_by then
      raise exception 'PACKAGE_OWNERSHIP_FIELDS_IMMUTABLE' using errcode = '23514';
    end if;
    select coalesce(sum(case when entry_type = 'debit' then quantity else -quantity end), 0)
      into v_used from public.lesson_package_ledger where package_id = old.id;
    if new.total_lessons < v_used then
      raise exception 'PACKAGE_TOTAL_BELOW_USED_BALANCE' using errcode = '23514';
    end if;
    if new.payment_status = 'refunded' and v_used > 0 then
      raise exception 'PACKAGE_ALREADY_USED_CANNOT_REFUND' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger lesson_packages_validate before insert or update on public.lesson_packages
for each row execute function private.validate_lesson_package();

create or replace function private.validate_classroom_lesson()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_package public.lesson_packages%rowtype; v_remaining integer;
begin
  if auth.uid() is null or new.teacher_user_id <> auth.uid() or new.created_by <> auth.uid()
    or not private.is_studio_staff(new.studio_id) then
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
    where id = new.package_id and studio_id = new.studio_id and student_profile_id = new.student_profile_id
    for update;
    if not found then raise exception 'PACKAGE_NOT_ASSIGNED_TO_STUDENT' using errcode = '23514'; end if;
    if v_package.payment_status <> 'paid' or v_package.status <> 'active' then
      raise exception 'PACKAGE_NOT_ACTIVE_OR_PAID' using errcode = '23514';
    end if;
    if v_package.subject <> new.subject or v_package.duration_minutes <> new.duration_minutes then
      raise exception 'PACKAGE_SUBJECT_OR_DURATION_MISMATCH' using errcode = '23514';
    end if;
    select v_package.total_lessons - coalesce(sum(case when entry_type = 'debit' then quantity else -quantity end), 0)
      into v_remaining from public.lesson_package_ledger where package_id = v_package.id;
    if v_remaining < 1 then raise exception 'PACKAGE_BALANCE_EMPTY' using errcode = '23514'; end if;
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
create trigger lessons_validate before insert or update on public.lessons
for each row execute function private.validate_classroom_lesson();

create or replace function private.write_lesson_history()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_event text; v_previous jsonb; v_new jsonb;
begin
  if tg_op = 'INSERT' then
    v_event := 'scheduled';
  else
    v_previous := jsonb_build_object('starts_at', old.starts_at, 'duration_minutes', old.duration_minutes,
      'status', old.status, 'subject', old.subject, 'topic', old.topic);
    if old.status is distinct from new.status and new.status = 'cancelled' then v_event := 'cancelled';
    elsif old.status is distinct from new.status and new.status = 'completed' then v_event := 'completed';
    elsif old.starts_at is distinct from new.starts_at or old.duration_minutes is distinct from new.duration_minutes then v_event := 'rescheduled';
    else v_event := 'updated';
    end if;
  end if;
  v_new := jsonb_build_object('starts_at', new.starts_at, 'duration_minutes', new.duration_minutes,
    'status', new.status, 'subject', new.subject, 'topic', new.topic);
  insert into public.lesson_history (studio_id, lesson_id, student_profile_id, actor_user_id, event_type, previous_values, new_values)
  values (new.studio_id, new.id, new.student_profile_id, auth.uid(), v_event, v_previous, v_new);
  return new;
end;
$$;
create trigger lessons_history_insert after insert on public.lessons for each row execute function private.write_lesson_history();
create trigger lessons_history_update after update on public.lessons for each row
when (old.starts_at is distinct from new.starts_at or old.duration_minutes is distinct from new.duration_minutes
  or old.status is distinct from new.status or old.subject is distinct from new.subject or old.topic is distinct from new.topic)
execute function private.write_lesson_history();

create or replace function private.complete_teacher_lesson_impl(p_lesson_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_lesson public.lessons%rowtype; v_package public.lesson_packages%rowtype; v_remaining integer; v_debited boolean := false;
begin
  if auth.uid() is null then raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000'; end if;
  select * into v_lesson from public.lessons where id = p_lesson_id for update;
  if not found then raise exception 'LESSON_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_lesson.teacher_user_id <> auth.uid() or not private.is_studio_staff(v_lesson.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode = '42501';
  end if;
  if v_lesson.status <> 'scheduled' then raise exception 'LESSON_NOT_SCHEDULED' using errcode = '23514'; end if;

  if v_lesson.package_id is not null then
    select * into v_package from public.lesson_packages where id = v_lesson.package_id for update;
    if not found or v_package.status <> 'active' or v_package.payment_status <> 'paid' then
      raise exception 'PACKAGE_NOT_ACTIVE_OR_PAID' using errcode = '23514';
    end if;
    select v_package.total_lessons - coalesce(sum(case when entry_type = 'debit' then quantity else -quantity end), 0)
      into v_remaining from public.lesson_package_ledger where package_id = v_package.id;
    if v_remaining < 1 then raise exception 'PACKAGE_BALANCE_EMPTY' using errcode = '23514'; end if;
    insert into public.lesson_package_ledger (studio_id, package_id, lesson_id, entry_type, quantity, note, idempotency_key, created_by)
    values (v_lesson.studio_id, v_package.id, v_lesson.id, 'debit', 1, 'Lesson completed',
      'lesson-complete:' || v_lesson.id::text, auth.uid());
    v_remaining := v_remaining - 1;
    v_debited := true;
    if v_remaining = 0 then
      update public.lesson_packages set status = 'completed' where id = v_package.id and status = 'active';
    end if;
  end if;

  perform set_config('app.classroom_lesson_completion', 'true', true);
  update public.lessons set status = 'completed', completed_at = now() where id = v_lesson.id;
  return jsonb_build_object('lesson_id', v_lesson.id, 'status', 'completed',
    'package_debited', v_debited, 'remaining_lessons', v_remaining);
end;
$$;

revoke all on function private.set_classroom_updated_at() from public, anon, authenticated;
revoke all on function private.validate_lesson_package() from public, anon, authenticated;
revoke all on function private.validate_classroom_lesson() from public, anon, authenticated;
revoke all on function private.write_lesson_history() from public, anon, authenticated;
revoke all on function private.complete_teacher_lesson_impl(uuid) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.complete_teacher_lesson_impl(uuid) to authenticated;

create or replace function public.complete_teacher_lesson(p_lesson_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.complete_teacher_lesson_impl(p_lesson_id); $$;
revoke all on function public.complete_teacher_lesson(uuid) from public, anon;
grant execute on function public.complete_teacher_lesson(uuid) to authenticated;

comment on table public.lessons is 'Studio-owned lesson appointments. Starts are stored as timestamptz; display uses studio timezone.';
comment on table public.lesson_packages is 'Purchased teaching bundles. Remaining balance is derived from the append-only lesson_package_ledger.';
comment on table public.lesson_package_ledger is 'Append-only package accounting; debit/credit entries are created by trusted database workflows.';
comment on table public.lesson_history is 'Append-only audit history for lesson scheduling, rescheduling, completion and cancellation.';
