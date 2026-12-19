-- Final, shared Fair Time snapshot after both participants leave or their presence expires.
alter table public.lesson_time_records
  add column if not exists finalized_at timestamptz;

create or replace function private.fair_time_snapshot_impl(p_lesson_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  l public.lessons%rowtype;
  r public.lesson_time_records%rowtype;
  actor text;
  stamp timestamptz;
  seen_count integer;
  active_count integer;
begin
  select * into l from public.lessons where id=p_lesson_id for update;
  if not found then
    raise exception 'FAIR_TIME_ACCESS_DENIED' using errcode='42501';
  end if;

  actor:=private.fair_time_actor(l);
  stamp:=clock_timestamp();
  perform private.fair_time_record(l,'online');

  -- A participant who has missed the 25-second heartbeat grace period is
  -- considered disconnected. Their confirmed interval already ends at last_seen.
  update private.fair_time_presence
     set active=false
   where lesson_id=l.id
     and active
     and last_seen < stamp-interval '25 seconds';

  select count(*) into seen_count
    from private.fair_time_presence
   where lesson_id=l.id;

  select count(*) into active_count
    from private.fair_time_presence
   where lesson_id=l.id
     and active
     and last_seen >= stamp-interval '25 seconds';

  -- Do not finalize a one-sided session: both roles must have joined at least once.
  if seen_count=2 and active_count=0 then
    update public.lesson_time_records
       set finalized_at=coalesce(finalized_at,stamp),
           updated_at=case when finalized_at is null then stamp else updated_at end
     where lesson_id=l.id;
  end if;

  select * into r from public.lesson_time_records where lesson_id=l.id;
  return jsonb_build_object(
    'actual_ms',r.actual_ms,
    'planned_ms',r.planned_ms,
    'both_active',active_count=2,
    'finalized',r.finalized_at is not null,
    'state',r.state
  );
end;
$$;
revoke all on function private.fair_time_snapshot_impl(uuid) from public,anon,authenticated;
grant execute on function private.fair_time_snapshot_impl(uuid) to authenticated;

create or replace function public.fair_time_snapshot(p_lesson_id uuid)
returns jsonb
language sql
security invoker
set search_path=''
as $$
  select private.fair_time_snapshot_impl(p_lesson_id)
      || jsonb_build_object('server_now',clock_timestamp());
$$;
revoke all on function public.fair_time_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.fair_time_snapshot(uuid) to authenticated;

-- Every heartbeat also expires stale presence and returns the authoritative final flag.
create or replace function public.fair_time_heartbeat(
  p_lesson_id uuid,
  p_connection_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare
  heartbeat_result jsonb;
  snapshot_result jsonb;
begin
  heartbeat_result:=private.fair_time_heartbeat_impl(p_lesson_id,p_connection_id,p_action);
  snapshot_result:=private.fair_time_snapshot_impl(p_lesson_id);
  return heartbeat_result || snapshot_result
      || jsonb_build_object('server_now',clock_timestamp());
end;
$$;
revoke all on function public.fair_time_heartbeat(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.fair_time_heartbeat(uuid,uuid,text) to authenticated;
