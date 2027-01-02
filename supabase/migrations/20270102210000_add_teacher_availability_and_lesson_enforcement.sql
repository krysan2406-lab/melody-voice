create table public.teacher_availability (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  teacher_user_id uuid not null references auth.users(id) on delete cascade,
  available_days smallint[] not null default array[1,2,3,4,5]::smallint[],
  available_from time not null default time '10:00',
  available_to time not null default time '18:00',
  timezone text not null default 'Europe/Oslo',
  booking_notice_hours integer not null default 24 check (booking_notice_hours between 0 and 720),
  booking_window_days integer not null default 60 check (booking_window_days between 1 and 365),
  buffer_minutes integer not null default 10 check (buffer_minutes between 0 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teacher_availability_valid_days check (
    cardinality(available_days) <= 7 and
    available_days <@ array[1,2,3,4,5,6,7]::smallint[]
  ),
  constraint teacher_availability_valid_hours check (available_from < available_to),
  constraint teacher_availability_teacher_studio_uidx unique (studio_id, teacher_user_id)
);

create index teacher_availability_teacher_idx
  on public.teacher_availability (teacher_user_id, studio_id);

alter table public.teacher_availability enable row level security;
grant select, insert, update, delete on public.teacher_availability to authenticated;

create policy teacher_availability_select_own
  on public.teacher_availability for select to authenticated
  using (teacher_user_id = (select auth.uid()) and private.is_studio_staff(studio_id));

create policy teacher_availability_insert_own
  on public.teacher_availability for insert to authenticated
  with check (
    teacher_user_id = (select auth.uid())
    and private.is_studio_staff(studio_id)
    and exists (
      select 1 from public.studio_members m
      where m.studio_id = teacher_availability.studio_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and m.role in ('owner','teacher')
    )
  );

create policy teacher_availability_update_own
  on public.teacher_availability for update to authenticated
  using (teacher_user_id = (select auth.uid()) and private.is_studio_staff(studio_id))
  with check (teacher_user_id = (select auth.uid()) and private.is_studio_staff(studio_id));

create policy teacher_availability_delete_own
  on public.teacher_availability for delete to authenticated
  using (teacher_user_id = (select auth.uid()) and private.is_studio_staff(studio_id));

create or replace function public.enforce_teacher_lesson_availability()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_days smallint[];
  v_from time;
  v_to time;
  v_timezone text;
  v_notice integer;
  v_window integer;
  v_buffer integer;
  v_local_start timestamp;
  v_local_end timestamp;
  v_local_now timestamp;
  v_weekday smallint;
begin
  if new.status <> 'scheduled' then
    return new;
  end if;

  select a.available_days, a.available_from, a.available_to, a.timezone,
         a.booking_notice_hours, a.booking_window_days, a.buffer_minutes
    into v_days, v_from, v_to, v_timezone, v_notice, v_window, v_buffer
  from public.teacher_availability a
  where a.studio_id = new.studio_id
    and a.teacher_user_id = new.teacher_user_id;

  if not found then
    select coalesce(s.timezone, 'Europe/Oslo')
      into v_timezone
    from public.studios s where s.id = new.studio_id;
    v_days := array[1,2,3,4,5]::smallint[];
    v_from := time '10:00';
    v_to := time '18:00';
    v_notice := 24;
    v_window := 60;
    v_buffer := 10;
  end if;

  if v_timezone is null or not exists (
    select 1 from pg_catalog.pg_timezone_names z where z.name = v_timezone
  ) then
    raise exception using errcode = 'P0001', message = 'TEACHER_AVAILABILITY_INVALID_TIMEZONE';
  end if;

  v_local_start := new.starts_at at time zone v_timezone;
  v_local_end := v_local_start + make_interval(mins => new.duration_minutes);
  v_local_now := now() at time zone v_timezone;
  v_weekday := extract(isodow from v_local_start)::smallint;

  if not (v_weekday = any(v_days)) then
    raise exception using errcode = 'P0001', message = 'TEACHER_AVAILABILITY_DAY_CLOSED';
  end if;

  if v_local_start::time < v_from or v_local_end::time > v_to
     or v_local_end::date <> v_local_start::date then
    raise exception using errcode = 'P0001', message = 'TEACHER_AVAILABILITY_OUTSIDE_HOURS';
  end if;

  if tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at then
    if new.starts_at < now() + make_interval(hours => v_notice) then
      raise exception using errcode = 'P0001', message = 'TEACHER_AVAILABILITY_BOOKING_NOTICE';
    end if;

    if new.starts_at > now() + make_interval(days => v_window) then
      raise exception using errcode = 'P0001', message = 'TEACHER_AVAILABILITY_BOOKING_WINDOW';
    end if;
  end if;

  if v_buffer > 0 and exists (
    select 1 from public.lessons l
    where l.studio_id = new.studio_id
      and l.teacher_user_id = new.teacher_user_id
      and l.status = 'scheduled'
      and l.id is distinct from new.id
      and tstzrange(
        l.starts_at - make_interval(mins => v_buffer),
        l.starts_at + make_interval(mins => l.duration_minutes + v_buffer),
        '[)'
      ) && tstzrange(
        new.starts_at,
        new.starts_at + make_interval(mins => new.duration_minutes),
        '[)'
      )
  ) then
    raise exception using errcode = 'P0001', message = 'TEACHER_AVAILABILITY_BUFFER_CONFLICT';
  end if;

  return new;
end;
$$;

drop trigger if exists lessons_enforce_teacher_availability on public.lessons;
create trigger lessons_enforce_teacher_availability
before insert or update of starts_at, duration_minutes, status, teacher_user_id, studio_id
on public.lessons
for each row execute function public.enforce_teacher_lesson_availability();
