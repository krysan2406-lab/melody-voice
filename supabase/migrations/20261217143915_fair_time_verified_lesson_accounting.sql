-- Fair Time: server-clock presence receipts and immutable settled time ledger.
-- Existing lesson/payment ledger remains unchanged. Only new or explicitly tracked sessions are recorded.
create table private.fair_time_config (
  singleton boolean primary key default true check(singleton),
  activated_at timestamptz not null default clock_timestamp()
);
insert into private.fair_time_config(singleton) values(true);
alter table private.fair_time_config enable row level security;
revoke all on private.fair_time_config from public,anon,authenticated;

alter table public.lessons add column fair_time_compensation boolean not null default false;
alter table public.lessons add constraint lessons_fair_time_compensation_no_package check(not fair_time_compensation or package_id is null);
grant insert(fair_time_compensation),update(fair_time_compensation) on public.lessons to authenticated;

create table public.lesson_time_records (
  lesson_id uuid primary key references public.lessons(id) on delete restrict,
  studio_id uuid not null references public.studios(id) on delete restrict,
  student_profile_id uuid not null references public.student_profiles(id) on delete restrict,
  package_id uuid references public.lesson_packages(id) on delete restrict,
  subject text not null check(subject in ('voice','piano')),
  planned_ms bigint not null check(planned_ms>=0),
  actual_ms bigint not null default 0 check(actual_ms>=0),
  credit_ms bigint not null default 0 check(credit_ms>=0),
  compensated_ms bigint not null default 0 check(compensated_ms>=0),
  bonus_ms bigint not null default 0 check(bonus_ms>=0),
  source text not null check(source in ('online','in_person','unverified')),
  compensation_only boolean not null default false,
  state text not null default 'tracking' check(state in ('tracking','settled','cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz
);
create index lesson_time_records_student_idx on public.lesson_time_records(studio_id,student_profile_id,subject,state);
create index lesson_time_records_package_idx on public.lesson_time_records(package_id);
create index lesson_time_records_profile_idx on public.lesson_time_records(student_profile_id);
alter table public.lesson_time_records enable row level security;
revoke all on public.lesson_time_records from public,anon,authenticated;
grant select on public.lesson_time_records to authenticated;
create policy lesson_time_records_participant_read on public.lesson_time_records for select to authenticated
using (exists(select 1 from public.lessons l where l.id=lesson_time_records.lesson_id));

create table private.fair_time_presence (
  lesson_id uuid not null references public.lessons(id) on delete restrict,
  role text not null check(role in ('teacher','student')),
  connection_id uuid not null,
  last_seen timestamptz not null,
  segment_start timestamptz not null,
  active boolean not null default true,
  primary key(lesson_id,role)
);
create table private.fair_time_intervals (
  lesson_id uuid not null references public.lessons(id) on delete restrict,
  role text not null check(role in ('teacher','student')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check(ends_at>starts_at),
  primary key(lesson_id,role,starts_at)
);
create index fair_time_intervals_lookup_idx on private.fair_time_intervals(lesson_id,role,ends_at);
alter table private.fair_time_presence enable row level security;
alter table private.fair_time_intervals enable row level security;
revoke all on private.fair_time_presence,private.fair_time_intervals from public,anon,authenticated;

create table private.fair_time_physical_confirmations (
  lesson_id uuid not null references public.lessons(id) on delete restrict,
  role text not null check(role in ('teacher','student')),
  minutes integer not null check(minutes between 0 and 240),
  confirmed_at timestamptz not null default clock_timestamp(),
  primary key(lesson_id,role)
);
alter table private.fair_time_physical_confirmations enable row level security;
revoke all on private.fair_time_physical_confirmations from public,anon,authenticated;

-- Every definer routine is private, uses qualified identifiers, and checks authenticated ownership.
create function private.fair_time_actor(p_lesson public.lessons)
returns text language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'AUTHENTICATION_REQUIRED' using errcode='28000'; end if;
  if p_lesson.teacher_user_id=auth.uid() and private.is_studio_staff(p_lesson.studio_id)
    and exists(select 1 from public.student_profiles sp join public.studio_members sm on sm.id=sp.studio_member_id and sm.studio_id=sp.studio_id
      where sp.id=p_lesson.student_profile_id and sp.studio_id=p_lesson.studio_id and sm.role='student' and sm.status='active') then
    return 'teacher';
  end if;
  if exists(select 1 from public.student_profiles sp join public.studio_members sm on sm.id=sp.studio_member_id and sm.studio_id=sp.studio_id
    where sp.id=p_lesson.student_profile_id and sp.studio_id=p_lesson.studio_id and sm.user_id=auth.uid() and sm.role='student' and sm.status='active') then
    return 'student';
  end if;
  raise exception 'FAIR_TIME_ACCESS_DENIED' using errcode='42501';
end $$;
revoke all on function private.fair_time_actor(public.lessons) from public,anon,authenticated;

create function private.fair_time_record(p_lesson public.lessons,p_source text)
returns void language sql security definer set search_path='' as $$
  insert into public.lesson_time_records(lesson_id,studio_id,student_profile_id,package_id,subject,planned_ms,source,compensation_only)
  values(p_lesson.id,p_lesson.studio_id,p_lesson.student_profile_id,p_lesson.package_id,p_lesson.subject,p_lesson.duration_minutes::bigint*60000,p_source,p_lesson.fair_time_compensation)
  on conflict(lesson_id) do nothing;
$$;
revoke all on function private.fair_time_record(public.lessons,text) from public,anon,authenticated;

-- Add only the intersection of two confirmed intervals. No client-supplied clock or duration.
create function private.fair_time_overlap_ms(p_lesson_id uuid,p_role text,p_start timestamptz,p_end timestamptz)
returns bigint language sql stable security definer set search_path='' as $$
  select coalesce(sum(floor(extract(epoch from (least(p_end,i.ends_at)-greatest(p_start,i.starts_at)))*1000))::bigint,0)
  from private.fair_time_intervals i
  where i.lesson_id=p_lesson_id and i.role<>p_role and i.ends_at>p_start and i.starts_at<p_end;
$$;
revoke all on function private.fair_time_overlap_ms(uuid,text,timestamptz,timestamptz) from public,anon,authenticated;

create function private.fair_time_heartbeat_impl(p_lesson_id uuid,p_connection_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  l public.lessons%rowtype; r public.lesson_time_records%rowtype; p private.fair_time_presence%rowtype;
  actor text; stamp timestamptz; other_active boolean; previous_found boolean; delta bigint:=0;
begin
  if p_connection_id is null or p_action is null or p_action not in ('join','beat','leave') then raise exception 'FAIR_TIME_BAD_ACTION' using errcode='22023'; end if;
  select * into l from public.lessons where id=p_lesson_id for update;
  if not found then raise exception 'FAIR_TIME_ACCESS_DENIED' using errcode='42501'; end if;
  actor:=private.fair_time_actor(l);
  stamp:=clock_timestamp();
  if l.status<>'scheduled' or l.delivery_mode<>'online' then raise exception 'FAIR_TIME_NOT_ACTIVE' using errcode='23514'; end if;
  if stamp<l.starts_at-interval '15 minutes' or stamp>l.starts_at+interval '4 hours' then raise exception 'FAIR_TIME_OUTSIDE_WINDOW' using errcode='23514'; end if;
  perform private.fair_time_record(l,'online');
  select * into p from private.fair_time_presence where lesson_id=l.id and role=actor;
  previous_found:=found;
  -- A new tab can take over only after the preceding tab expires or explicitly leaves.
  if previous_found and p.connection_id<>p_connection_id and p.active and p.last_seen>stamp-interval '25 seconds' then
    raise exception 'FAIR_TIME_OTHER_CONNECTION' using errcode='23514';
  end if;
  -- A late leave from an older tab must never close the replacement connection.
  if previous_found and p.connection_id<>p_connection_id and p_action='leave' then
    raise exception 'FAIR_TIME_OTHER_CONNECTION' using errcode='23514';
  end if;
  if p_action='beat' and (not previous_found or p.connection_id<>p_connection_id or not p.active) then
    raise exception 'FAIR_TIME_JOIN_REQUIRED' using errcode='23514';
  end if;
  if p_action='leave' and not previous_found then
    raise exception 'FAIR_TIME_NOT_ACTIVE' using errcode='23514';
  end if;
  if previous_found and p.connection_id=p_connection_id and p.active and p_action<>'join'
    and stamp>p.last_seen and stamp<=p.last_seen+interval '25 seconds' then
    -- Frequent retries must not generate unnecessary intervals. Leave may close a partial interval.
    if p_action='leave' or stamp>=p.last_seen+interval '2 seconds' then
      delta:=private.fair_time_overlap_ms(l.id,actor,p.last_seen,stamp);
      insert into private.fair_time_intervals(lesson_id,role,starts_at,ends_at)
      values(l.id,actor,p.segment_start,stamp)
      on conflict(lesson_id,role,starts_at) do update set ends_at=excluded.ends_at;
      update private.fair_time_presence set last_seen=stamp,active=(p_action<>'leave') where lesson_id=l.id and role=actor;
      update public.lesson_time_records set actual_ms=actual_ms+delta,updated_at=stamp where lesson_id=l.id;
    end if;
  elsif p_action='leave' then
    update private.fair_time_presence set active=false where lesson_id=l.id and role=actor and connection_id=p_connection_id;
  else
    -- Join/disconnect/recovery starts a fresh segment; an unconfirmed gap earns no time.
    insert into private.fair_time_presence(lesson_id,role,connection_id,last_seen,segment_start,active)
    values(l.id,actor,p_connection_id,stamp,stamp,true)
    on conflict(lesson_id,role) do update set connection_id=excluded.connection_id,last_seen=excluded.last_seen,segment_start=excluded.segment_start,active=true;
  end if;
  select exists(select 1 from private.fair_time_presence where lesson_id=l.id and role<>actor and active and last_seen>=stamp-interval '25 seconds') into other_active;
  select * into r from public.lesson_time_records where lesson_id=l.id;
  return jsonb_build_object('actual_ms',r.actual_ms,'planned_ms',r.planned_ms,'both_active',other_active and p_action<>'leave','state',r.state);
end $$;
revoke all on function private.fair_time_heartbeat_impl(uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.fair_time_heartbeat_impl(uuid,uuid,text) to authenticated;
create function public.fair_time_heartbeat(p_lesson_id uuid,p_connection_id uuid,p_action text)
returns jsonb language sql security invoker set search_path='' as $$
 select private.fair_time_heartbeat_impl(p_lesson_id,p_connection_id,p_action);
$$;
revoke all on function public.fair_time_heartbeat(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.fair_time_heartbeat(uuid,uuid,text) to authenticated;

-- Physical meetings require independent matching statements, never one-sided editable duration.
create function private.fair_time_confirm_physical_impl(p_lesson_id uuid,p_minutes integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.lessons%rowtype; actor text; other_minutes integer; r public.lesson_time_records%rowtype;
begin
  select * into l from public.lessons where id=p_lesson_id for update;
  if not found then raise exception 'FAIR_TIME_ACCESS_DENIED' using errcode='42501'; end if;
  actor:=private.fair_time_actor(l);
  if l.status<>'scheduled' or l.delivery_mode<>'in_person' or l.starts_at>clock_timestamp()
    or p_minutes is null or p_minutes<0 or p_minutes>240 then raise exception 'FAIR_TIME_BAD_CONFIRMATION' using errcode='23514'; end if;
  if l.starts_at+make_interval(mins=>p_minutes)>clock_timestamp() then raise exception 'FAIR_TIME_BAD_CONFIRMATION' using errcode='23514'; end if;
  perform private.fair_time_record(l,'in_person');
  select * into r from public.lesson_time_records where lesson_id=l.id;
  if exists(select 1 from private.fair_time_physical_confirmations where lesson_id=l.id group by lesson_id having count(*)=2 and min(minutes)=max(minutes)) then
    if r.actual_ms<>p_minutes::bigint*60000 then raise exception 'FAIR_TIME_ALREADY_CONFIRMED' using errcode='23514'; end if;
    return jsonb_build_object('matched',true,'actual_ms',r.actual_ms);
  end if;
  insert into private.fair_time_physical_confirmations(lesson_id,role,minutes) values(l.id,actor,p_minutes)
  on conflict(lesson_id,role) do update set minutes=excluded.minutes,confirmed_at=clock_timestamp();
  select minutes into other_minutes from private.fair_time_physical_confirmations where lesson_id=l.id and role<>actor;
  if other_minutes=p_minutes then
    update public.lesson_time_records set actual_ms=p_minutes::bigint*60000,updated_at=clock_timestamp() where lesson_id=l.id;
  end if;
  return jsonb_build_object('matched',coalesce(other_minutes=p_minutes,false),'actual_ms',case when other_minutes=p_minutes then p_minutes::bigint*60000 else null end);
end $$;
revoke all on function private.fair_time_confirm_physical_impl(uuid,integer) from public,anon,authenticated;
grant execute on function private.fair_time_confirm_physical_impl(uuid,integer) to authenticated;
create function public.fair_time_confirm_physical(p_lesson_id uuid,p_minutes integer)
returns jsonb language sql security invoker set search_path='' as $$
 select private.fair_time_confirm_physical_impl(p_lesson_id,p_minutes);
$$;
revoke all on function public.fair_time_confirm_physical(uuid,integer) from public,anon,authenticated;
grant execute on function public.fair_time_confirm_physical(uuid,integer) to authenticated;

-- A single student/subject balance is carried across paid packages. Serialize settlement per student.
create function private.fair_time_balance(p_studio uuid,p_student uuid,p_subject text)
returns bigint language sql volatile security definer set search_path='' as $$
 select greatest(0,coalesce(sum(credit_ms-compensated_ms),0)::bigint)
 from public.lesson_time_records where studio_id=p_studio and student_profile_id=p_student and subject=p_subject and state='settled';
$$;
revoke all on function private.fair_time_balance(uuid,uuid,text) from public,anon,authenticated;

create function private.fair_time_guard_lesson()
returns trigger language plpgsql security definer set search_path='' as $$
declare r public.lesson_time_records%rowtype;
begin
  if tg_op='UPDATE' then
    select * into r from public.lesson_time_records where lesson_id=old.id;
    if found then
      if (new.student_profile_id,new.studio_id,new.teacher_user_id,new.package_id,new.subject,new.duration_minutes,new.delivery_mode,new.starts_at,new.fair_time_compensation)
        is distinct from (old.student_profile_id,old.studio_id,old.teacher_user_id,old.package_id,old.subject,old.duration_minutes,old.delivery_mode,old.starts_at,old.fair_time_compensation) then
        raise exception 'FAIR_TIME_LESSON_ALREADY_TRACKED' using errcode='23514';
      end if;
      if new.status='cancelled' and (r.actual_ms>0 or exists(select 1 from private.fair_time_physical_confirmations where lesson_id=old.id)) then
        raise exception 'FAIR_TIME_RECORD_CANNOT_CANCEL' using errcode='23514';
      end if;
    end if;
  end if;
  if new.fair_time_compensation and new.status='scheduled' then
    if private.fair_time_balance(new.studio_id,new.student_profile_id,new.subject)<=0 then raise exception 'FAIR_TIME_NO_CREDIT' using errcode='23514'; end if;
  end if;
  return new;
end $$;
revoke all on function private.fair_time_guard_lesson() from public,anon,authenticated;
create trigger fair_time_guard_lesson before insert or update on public.lessons for each row execute function private.fair_time_guard_lesson();

-- Settlement is atomic with the existing complete_teacher_lesson transaction.
create function private.fair_time_settle_lesson()
returns trigger language plpgsql security definer set search_path='' as $$
declare r public.lesson_time_records%rowtype; owed bigint; deficit bigint:=0; compensation bigint:=0; bonus bigint:=0;
begin
  if old.status=new.status or new.status not in ('completed','cancelled') then return new; end if;
  if new.status='cancelled' then
    update public.lesson_time_records set state='cancelled',updated_at=clock_timestamp() where lesson_id=new.id and state='tracking';
    return new;
  end if;
  select * into r from public.lesson_time_records where lesson_id=new.id;
  if not found then
    -- Do not rewrite past, previously untracked teaching history.
    if new.starts_at<(select activated_at from private.fair_time_config where singleton) and not new.fair_time_compensation then return new; end if;
    if new.package_id is null and not new.fair_time_compensation then return new; end if;
    perform private.fair_time_record(new,'unverified');
    select * into r from public.lesson_time_records where lesson_id=new.id;
  end if;
  if r.state<>'tracking' then raise exception 'FAIR_TIME_ALREADY_SETTLED' using errcode='23514'; end if;
  if new.delivery_mode='in_person' and not exists(select 1 from private.fair_time_physical_confirmations where lesson_id=new.id group by lesson_id having count(*)=2 and min(minutes)=max(minutes)) then
    raise exception 'FAIR_TIME_PHYSICAL_CONFIRMATION_REQUIRED' using errcode='23514';
  end if;
  if new.delivery_mode='online' and (select count(*) from private.fair_time_presence where lesson_id=new.id and active and last_seen>clock_timestamp()-interval '25 seconds')=2 then
    raise exception 'FAIR_TIME_ROOM_STILL_ACTIVE' using errcode='23514';
  end if;
  perform 1 from public.student_profiles where id=new.student_profile_id for update;
  owed:=private.fair_time_balance(new.studio_id,new.student_profile_id,new.subject);
  if new.fair_time_compensation then
    compensation:=least(owed,r.actual_ms);
    bonus:=r.actual_ms-compensation;
  elsif new.package_id is not null then
    deficit:=greatest(0,r.planned_ms-r.actual_ms);
    compensation:=least(owed,greatest(0,r.actual_ms-r.planned_ms));
    bonus:=greatest(0,r.actual_ms-r.planned_ms-compensation);
  end if;
  update public.lesson_time_records set state='settled',credit_ms=deficit,compensated_ms=compensation,bonus_ms=bonus,
    settled_at=clock_timestamp(),updated_at=clock_timestamp() where lesson_id=new.id;
  return new;
end $$;
revoke all on function private.fair_time_settle_lesson() from public,anon,authenticated;
create trigger fair_time_settle_lesson after update of status on public.lessons for each row execute function private.fair_time_settle_lesson();
