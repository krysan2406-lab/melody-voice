create table public.student_notifications (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  student_profile_id uuid not null references public.student_profiles(id) on delete restrict,
  lesson_id uuid not null references public.lessons(id) on delete restrict,
  notification_type text not null
    check (notification_type in ('lesson_cancelled', 'lesson_rescheduled')),
  subject text not null check (subject in ('voice', 'piano')),
  previous_starts_at timestamptz not null,
  new_starts_at timestamptz,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint student_notification_timing_check check (
    (notification_type = 'lesson_cancelled' and new_starts_at is null)
    or
    (notification_type = 'lesson_rescheduled' and new_starts_at is not null
      and new_starts_at is distinct from previous_starts_at)
  )
);

create index student_notifications_student_created_idx
  on public.student_notifications (studio_id, student_profile_id, created_at desc);

create index student_notifications_unread_idx
  on public.student_notifications (student_profile_id, created_at desc)
  where read_at is null;

alter table public.student_notifications enable row level security;
revoke all on public.student_notifications from public, anon, authenticated;
grant select on public.student_notifications to authenticated;
grant update (read_at) on public.student_notifications to authenticated;

create policy student_notifications_select_own
  on public.student_notifications
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = student_notifications.student_profile_id
        and sp.studio_id = student_notifications.studio_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'student'
        and sm.status = 'active'
    )
  );

create policy student_notifications_update_own
  on public.student_notifications
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = student_notifications.student_profile_id
        and sp.studio_id = student_notifications.studio_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'student'
        and sm.status = 'active'
    )
  )
  with check (
    exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = student_notifications.student_profile_id
        and sp.studio_id = student_notifications.studio_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'student'
        and sm.status = 'active'
    )
  );

create or replace function private.guard_student_notification_read_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if new.id is distinct from old.id
    or new.studio_id is distinct from old.studio_id
    or new.student_profile_id is distinct from old.student_profile_id
    or new.lesson_id is distinct from old.lesson_id
    or new.notification_type is distinct from old.notification_type
    or new.subject is distinct from old.subject
    or new.previous_starts_at is distinct from old.previous_starts_at
    or new.new_starts_at is distinct from old.new_starts_at
    or new.created_at is distinct from old.created_at then
    raise exception 'STUDENT_NOTIFICATION_CONTENT_IS_IMMUTABLE'
      using errcode = '42501';
  end if;

  if old.read_at is not null or new.read_at is null then
    raise exception 'STUDENT_NOTIFICATION_READ_STATE_CAN_ONLY_BE_SET_ONCE'
      using errcode = '42501';
  end if;

  new.read_at := now();
  return new;
end;
$function$;

create trigger student_notifications_guard_read_update
  before update on public.student_notifications
  for each row execute function private.guard_student_notification_read_update();

create or replace function private.notify_student_of_lesson_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_type text;
  v_new_starts_at timestamptz;
begin
  if v_actor is null
    or v_actor <> old.teacher_user_id
    or v_actor <> new.teacher_user_id
    or not private.is_studio_staff(old.studio_id)
    or new.studio_id <> old.studio_id
    or new.student_profile_id <> old.student_profile_id then
    return new;
  end if;

  if old.status = 'scheduled' and new.status = 'cancelled' then
    v_type := 'lesson_cancelled';
    v_new_starts_at := null;
  elsif old.status = 'scheduled'
    and new.status = 'scheduled'
    and old.starts_at is distinct from new.starts_at then
    v_type := 'lesson_rescheduled';
    v_new_starts_at := new.starts_at;
  else
    return new;
  end if;

  insert into public.student_notifications (
    studio_id,
    student_profile_id,
    lesson_id,
    notification_type,
    subject,
    previous_starts_at,
    new_starts_at
  )
  values (
    new.studio_id,
    new.student_profile_id,
    new.id,
    v_type,
    new.subject,
    old.starts_at,
    v_new_starts_at
  );

  return new;
end;
$function$;

revoke all on function private.notify_student_of_lesson_change() from public, anon, authenticated;
revoke all on function private.guard_student_notification_read_update() from public, anon, authenticated;

create trigger lessons_notify_student_after_update
  after update on public.lessons
  for each row
  when (
    (old.status = 'scheduled' and new.status = 'cancelled')
    or
    (old.status = 'scheduled' and new.status = 'scheduled'
      and old.starts_at is distinct from new.starts_at)
  )
  execute function private.notify_student_of_lesson_change();

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'student_notifications'
  ) then
    alter publication supabase_realtime add table public.student_notifications;
  end if;
end
$$;
