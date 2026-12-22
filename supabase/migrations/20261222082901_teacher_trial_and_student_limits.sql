-- Teacher SaaS subscription trial and server-side student limits.
-- Trial is 7 days, no payment method, and never converts automatically.

create or replace function private.initialize_teacher_trial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.role = 'owner' and new.status = 'active' then
    insert into public.teacher_subscriptions (
      studio_id, plan_key, status, trial_end
    )
    values (
      new.studio_id, 'starter', 'trialing', now() + interval '7 days'
    )
    on conflict (studio_id) do nothing;
  end if;
  return new;
end;
$function$;

revoke all on function private.initialize_teacher_trial() from public, anon, authenticated;

drop trigger if exists studio_members_initialize_teacher_trial on public.studio_members;
create trigger studio_members_initialize_teacher_trial
  after insert on public.studio_members
  for each row
  when (new.role = 'owner' and new.status = 'active')
  execute function private.initialize_teacher_trial();

-- Existing development studios receive a one-time 7-day no-card trial.
insert into public.teacher_subscriptions (studio_id, plan_key, status, trial_end)
select sm.studio_id, 'starter', 'trialing', now() + interval '7 days'
from public.studio_members sm
where sm.role = 'owner' and sm.status = 'active'
on conflict (studio_id) do nothing;

create or replace function private.enforce_teacher_student_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan text;
  v_status text;
  v_trial_end timestamptz;
  v_limit integer;
  v_active_count integer;
begin
  if new.role <> 'student' or new.status <> 'active' then
    return new;
  end if;

  -- Serialize concurrent joins/invitations for the same studio.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.studio_id::text, 20261222)
  );

  select ts.plan_key, ts.status, ts.trial_end
    into v_plan, v_status, v_trial_end
  from public.teacher_subscriptions ts
  where ts.studio_id = new.studio_id
  for update;

  if not found then
    raise exception 'TEACHER_SUBSCRIPTION_REQUIRED'
      using errcode = '42501';
  end if;

  if v_status = 'trialing' and v_trial_end > now() then
    v_limit := 1;
  elsif v_status = 'active' then
    v_limit := case v_plan
      when 'starter' then 3
      when 'studio' then 6
      when 'pro' then 15
      else 0
    end;
  else
    raise exception 'TEACHER_SUBSCRIPTION_INACTIVE'
      using errcode = '42501';
  end if;

  select count(*)::integer
    into v_active_count
  from public.studio_members sm
  where sm.studio_id = new.studio_id
    and sm.role = 'student'
    and sm.status = 'active'
    and (tg_op = 'INSERT' or sm.id <> new.id);

  if v_active_count >= v_limit then
    raise exception 'TEACHER_STUDENT_LIMIT_REACHED:%', v_limit
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_teacher_student_capacity() from public, anon, authenticated;

drop trigger if exists studio_members_enforce_teacher_student_capacity on public.studio_members;
create trigger studio_members_enforce_teacher_student_capacity
  before insert or update of role, status, studio_id on public.studio_members
  for each row
  execute function private.enforce_teacher_student_capacity();

-- Invitations reserve a student seat, so a teacher cannot send unlimited
-- pending invitations during a one-student trial or beyond a paid plan limit.
create or replace function private.enforce_teacher_invitation_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_plan text;
  v_status text;
  v_trial_end timestamptz;
  v_limit integer;
  v_reserved_count integer;
begin
  if new.role <> 'student' then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.studio_id::text, 20261222)
  );

  select ts.plan_key, ts.status, ts.trial_end
    into v_plan, v_status, v_trial_end
  from public.teacher_subscriptions ts
  where ts.studio_id = new.studio_id
  for update;

  if not found then
    raise exception 'TEACHER_SUBSCRIPTION_REQUIRED'
      using errcode = '42501';
  end if;

  if v_status = 'trialing' and v_trial_end > now() then
    v_limit := 1;
  elsif v_status = 'active' then
    v_limit := case v_plan
      when 'starter' then 3
      when 'studio' then 6
      when 'pro' then 15
      else 0
    end;
  else
    raise exception 'TEACHER_SUBSCRIPTION_INACTIVE'
      using errcode = '42501';
  end if;

  select
    (select count(*) from public.studio_members sm
      where sm.studio_id = new.studio_id
        and sm.role = 'student'
        and sm.status = 'active')
    +
    (select count(*) from private.studio_invitations si
      where si.studio_id = new.studio_id
        and si.role = 'student'
        and si.accepted_at is null
        and si.revoked_at is null
        and si.expires_at > now())
    into v_reserved_count;

  if v_reserved_count >= v_limit then
    raise exception 'TEACHER_STUDENT_LIMIT_REACHED:%', v_limit
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_teacher_invitation_capacity() from public, anon, authenticated;

drop trigger if exists studio_invitations_enforce_teacher_capacity on private.studio_invitations;
create trigger studio_invitations_enforce_teacher_capacity
  before insert on private.studio_invitations
  for each row
  execute function private.enforce_teacher_invitation_capacity();

comment on table public.teacher_subscriptions is
  'Teacher SaaS subscription state. New studio owners receive a 7-day no-card trial; paid subscription activation is server-managed.';
