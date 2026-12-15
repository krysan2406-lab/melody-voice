-- Move privileged studio creation into the non-exposed private schema.
-- The public RPC becomes SECURITY INVOKER and only delegates to this guarded helper.

create index studios_created_by_idx on public.studios (created_by);
create index studio_members_invited_by_idx on public.studio_members (invited_by);

create or replace function private.create_classroom_studio_impl(
  p_name text,
  p_timezone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_studio_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_name is null or char_length(trim(p_name)) not between 1 and 160 then
    raise exception 'Studio name must contain between 1 and 160 characters'
      using errcode = '22023';
  end if;

  if p_timezone is null or char_length(trim(p_timezone)) not between 1 and 80
     or not exists (
       select 1 from pg_catalog.pg_timezone_names
       where name = trim(p_timezone)
     ) then
    raise exception 'A valid IANA timezone is required' using errcode = '22023';
  end if;

  insert into public.studios (name, timezone, created_by)
  values (trim(p_name), trim(p_timezone), v_user_id)
  returning id into v_studio_id;

  insert into public.studio_members (studio_id, user_id, role, status)
  values (v_studio_id, v_user_id, 'owner', 'active');

  return v_studio_id;
end;
$$;

revoke all on function private.create_classroom_studio_impl(text, text) from public, anon;
grant execute on function private.create_classroom_studio_impl(text, text) to authenticated;

create or replace function public.create_classroom_studio(
  p_name text,
  p_timezone text default 'Europe/Oslo'
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.create_classroom_studio_impl(p_name, p_timezone);
$$;

revoke all on function public.create_classroom_studio(text, text) from public, anon;
grant execute on function public.create_classroom_studio(text, text) to authenticated;
