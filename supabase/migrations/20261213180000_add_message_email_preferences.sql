-- Per-account email preference for full-copy classroom message notifications.
-- No preference row means enabled, preserving the current notification behavior.

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_messages_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public, anon;
grant select, insert, update on public.notification_preferences to authenticated;

create policy notification_preferences_select_own
  on public.notification_preferences
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy notification_preferences_insert_own
  on public.notification_preferences
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy notification_preferences_update_own
  on public.notification_preferences
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function private.guard_notification_preference_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'NOTIFICATION_PREFERENCE_OWNER_IS_IMMUTABLE'
      using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function private.guard_notification_preference_update()
  from public, anon, authenticated;

create trigger notification_preferences_guard_update
  before update on public.notification_preferences
  for each row execute function private.guard_notification_preference_update();

-- Stop queued message emails when the account disables email notifications.
create or replace function private.cancel_disabled_message_email_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.email_messages_enabled is distinct from new.email_messages_enabled
    and new.email_messages_enabled = false then
    update private.classroom_message_email_outbox
       set status = 'failed',
           locked_until = null,
           last_error = 'Recipient disabled message email notifications.'
     where recipient_user_id = new.user_id
       and status in ('pending', 'processing');
  end if;
  return new;
end;
$function$;

revoke all on function private.cancel_disabled_message_email_notifications()
  from public, anon, authenticated, service_role;

create trigger notification_preferences_cancel_pending_emails
  after update of email_messages_enabled on public.notification_preferences
  for each row execute function private.cancel_disabled_message_email_notifications();

-- Honor each recipient's own preference before creating an email outbox item.
create or replace function private.enqueue_classroom_message_email_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sender_role text;
  v_student_invited_by uuid;
begin
  select member.role
    into v_sender_role
  from public.studio_members as member
  where member.studio_id = new.studio_id
    and member.user_id = new.sender_user_id
    and member.status = 'active'
  limit 1;

  if v_sender_role = 'student' then
    select student_member.invited_by
      into v_student_invited_by
    from public.student_profiles as student
    join public.studio_members as student_member
      on student_member.id = student.studio_member_id
     and student_member.studio_id = student.studio_id
    where student.id = new.student_profile_id
      and student.studio_id = new.studio_id
      and student_member.user_id = new.sender_user_id
      and student_member.role = 'student'
      and student_member.status = 'active'
    limit 1;

    if not found then
      return new;
    end if;

    if v_student_invited_by is not null and not exists (
      select 1
      from public.studio_members as assigned_staff
      where assigned_staff.studio_id = new.studio_id
        and assigned_staff.user_id = v_student_invited_by
        and assigned_staff.role in ('owner', 'teacher')
        and assigned_staff.status = 'active'
    ) then
      v_student_invited_by := null;
    end if;

    insert into private.classroom_message_email_outbox (
      message_id, recipient_user_id
    )
    select new.id, staff.user_id
    from public.studio_members as staff
    left join public.notification_preferences as preferences
      on preferences.user_id = staff.user_id
    where staff.studio_id = new.studio_id
      and staff.role in ('owner', 'teacher')
      and staff.status = 'active'
      and staff.user_id <> new.sender_user_id
      and (v_student_invited_by is null or staff.user_id = v_student_invited_by)
      and coalesce(preferences.email_messages_enabled, true)
    on conflict (message_id, recipient_user_id) do nothing;

  elsif v_sender_role in ('owner', 'teacher') then
    insert into private.classroom_message_email_outbox (
      message_id, recipient_user_id
    )
    select new.id, student_member.user_id
    from public.student_profiles as student
    join public.studio_members as student_member
      on student_member.id = student.studio_member_id
     and student_member.studio_id = student.studio_id
    left join public.notification_preferences as preferences
      on preferences.user_id = student_member.user_id
    where student.id = new.student_profile_id
      and student.studio_id = new.studio_id
      and student_member.role = 'student'
      and student_member.status = 'active'
      and student_member.user_id <> new.sender_user_id
      and coalesce(preferences.email_messages_enabled, true)
    on conflict (message_id, recipient_user_id) do nothing;
  else
    return new;
  end if;

  begin
    perform private.dispatch_pending_classroom_message_emails();
  exception when others then
    raise warning 'Could not dispatch classroom message email notification (SQLSTATE %).', sqlstate;
  end;

  return new;
end;
$function$;

revoke all on function private.enqueue_classroom_message_email_notifications()
  from public, anon, authenticated, service_role;
