create table private.invitation_lookup_rate_limits (
  window_start timestamptz not null,
  scope_key text not null,
  request_count integer not null check (request_count > 0),
  primary key (window_start, scope_key)
);
alter table private.invitation_lookup_rate_limits enable row level security;
revoke all on private.invitation_lookup_rate_limits from public, anon, authenticated;

create or replace function public.get_student_invitation_details(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_subjects text[];
  v_duration integer;
  v_studio_name text;
  v_window timestamptz := date_trunc('minute', clock_timestamp());
  v_hash bytea;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  v_hash := extensions.digest(p_token, 'sha256');
  -- Shared fixed window caps distributed guessing; per-token quota limits repeated lookups.
  insert into private.invitation_lookup_rate_limits as limits (window_start, scope_key, request_count)
  values (v_window, 'global', 1)
  on conflict (window_start, scope_key) do update
    set request_count = limits.request_count + 1
    where limits.request_count < 600;
  if not found then raise exception 'INVITATION_LOOKUP_RATE_LIMIT' using errcode = 'PT429'; end if;
  delete from private.invitation_lookup_rate_limits where window_start < v_window - interval '2 minutes';
  insert into private.invitation_lookup_rate_limits as limits (window_start, scope_key, request_count)
  values (v_window, encode(v_hash, 'hex'), 1)
  on conflict (window_start, scope_key) do update
    set request_count = limits.request_count + 1
    where limits.request_count < 30;
  if not found then raise exception 'INVITATION_LOOKUP_RATE_LIMIT' using errcode = 'PT429'; end if;
  select i.subjects, i.lesson_duration_minutes, s.name
    into v_subjects, v_duration, v_studio_name
  from private.studio_invitations i
  join public.studios s on s.id = i.studio_id
  where i.token_hash = v_hash
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
  if not found then return null; end if;
  return jsonb_build_object('studio_name',v_studio_name,'subjects',coalesce(v_subjects,'{}'::text[]),'lesson_duration_minutes',v_duration);
end;
$$;
revoke execute on function public.get_student_invitation_details(text) from public, anon, authenticated;
grant execute on function public.get_student_invitation_details(text) to service_role;
