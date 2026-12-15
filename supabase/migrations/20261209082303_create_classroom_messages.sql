
create table public.classroom_messages (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  student_profile_id uuid not null references public.student_profiles(id) on delete restrict,
  sender_user_id uuid not null references auth.users(id) on delete restrict,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint classroom_messages_body_length check (
    char_length(btrim(body)) between 1 and 2000
  )
);

comment on table public.classroom_messages is
  'Private one-to-one messages between an active studio student and studio staff. Read status is recipient-controlled.';

create index classroom_messages_thread_created_idx
  on public.classroom_messages (studio_id, student_profile_id, created_at desc);

create index classroom_messages_unread_idx
  on public.classroom_messages (studio_id, student_profile_id, read_at)
  where read_at is null;

create or replace function private.classroom_message_is_own_student(
  p_studio_id uuid,
  p_student_profile_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.student_profiles sp
    join public.studio_members sm
      on sm.id = sp.studio_member_id
     and sm.studio_id = sp.studio_id
    where sp.id = p_student_profile_id
      and sp.studio_id = p_studio_id
      and sm.user_id = (select auth.uid())
      and sm.role = 'student'
      and sm.status = 'active'
  );
$function$;

create or replace function private.classroom_message_student_is_active(
  p_studio_id uuid,
  p_student_profile_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.student_profiles sp
    join public.studio_members sm
      on sm.id = sp.studio_member_id
     and sm.studio_id = sp.studio_id
    where sp.id = p_student_profile_id
      and sp.studio_id = p_studio_id
      and sm.role = 'student'
      and sm.status = 'active'
  );
$function$;

revoke all on function private.classroom_message_is_own_student(uuid, uuid) from public, anon;
revoke all on function private.classroom_message_student_is_active(uuid, uuid) from public, anon;
grant execute on function private.classroom_message_is_own_student(uuid, uuid) to authenticated;
grant execute on function private.classroom_message_student_is_active(uuid, uuid) to authenticated;

create or replace function private.validate_classroom_message_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null
    or new.sender_user_id <> (select auth.uid()) then
    raise exception 'MESSAGE_SENDER_MISMATCH' using errcode = '42501';
  end if;

  if char_length(btrim(new.body)) not between 1 and 2000 then
    raise exception 'MESSAGE_BODY_INVALID' using errcode = '22023';
  end if;

  if not private.classroom_message_student_is_active(new.studio_id, new.student_profile_id) then
    raise exception 'STUDENT_NOT_ACTIVE_IN_STUDIO' using errcode = '42501';
  end if;

  if not private.is_studio_staff(new.studio_id)
    and not private.classroom_message_is_own_student(new.studio_id, new.student_profile_id) then
    raise exception 'MESSAGE_THREAD_ACCESS_DENIED' using errcode = '42501';
  end if;

  -- Sender controls neither message timestamp nor initial read state.
  new.created_at := now();
  new.read_at := null;
  return new;
end;
$function$;

create or replace function private.guard_classroom_message_read_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or old.sender_user_id = (select auth.uid()) then
    raise exception 'ONLY_RECIPIENT_CAN_MARK_MESSAGE_READ' using errcode = '42501';
  end if;

  if new.id is distinct from old.id
    or new.studio_id is distinct from old.studio_id
    or new.student_profile_id is distinct from old.student_profile_id
    or new.sender_user_id is distinct from old.sender_user_id
    or new.body is distinct from old.body
    or new.created_at is distinct from old.created_at then
    raise exception 'MESSAGE_CONTENT_IS_IMMUTABLE' using errcode = '42501';
  end if;

  if old.read_at is not null or new.read_at is null then
    raise exception 'MESSAGE_READ_STATE_CAN_ONLY_BE_SET_ONCE' using errcode = '42501';
  end if;

  if not private.is_studio_staff(old.studio_id)
    and not private.classroom_message_is_own_student(old.studio_id, old.student_profile_id) then
    raise exception 'MESSAGE_THREAD_ACCESS_DENIED' using errcode = '42501';
  end if;

  new.read_at := now();
  return new;
end;
$function$;

create trigger classroom_messages_validate_insert
  before insert on public.classroom_messages
  for each row execute function private.validate_classroom_message_insert();

create trigger classroom_messages_guard_read_update
  before update on public.classroom_messages
  for each row execute function private.guard_classroom_message_read_update();

alter table public.classroom_messages enable row level security;

create policy classroom_messages_select_participants
  on public.classroom_messages
  for select
  to authenticated
  using (
    (select private.is_studio_staff(studio_id))
    or (select private.classroom_message_is_own_student(studio_id, student_profile_id))
  );

create policy classroom_messages_insert_participants
  on public.classroom_messages
  for insert
  to authenticated
  with check (
    sender_user_id = (select auth.uid())
    and (select private.classroom_message_student_is_active(studio_id, student_profile_id))
    and (
      (select private.is_studio_staff(studio_id))
      or (select private.classroom_message_is_own_student(studio_id, student_profile_id))
    )
  );

create policy classroom_messages_update_recipients
  on public.classroom_messages
  for update
  to authenticated
  using (
    sender_user_id <> (select auth.uid())
    and (
      (select private.is_studio_staff(studio_id))
      or (select private.classroom_message_is_own_student(studio_id, student_profile_id))
    )
  )
  with check (
    sender_user_id <> (select auth.uid())
    and (
      (select private.is_studio_staff(studio_id))
      or (select private.classroom_message_is_own_student(studio_id, student_profile_id))
    )
  );

revoke all on public.classroom_messages from public, anon;
grant select, insert, update on public.classroom_messages to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'classroom_messages'
  ) then
    alter publication supabase_realtime add table public.classroom_messages;
  end if;
end
$$;
