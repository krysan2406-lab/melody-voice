-- Melody Voice Classroom: identity and studio tenancy foundation.
-- All authorization is derived from trusted database rows, never user-editable metadata.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 120),
  avatar_path text,
  locale text not null default 'no' check (locale in ('no', 'uk', 'ru', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.studios (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  timezone text not null default 'Europe/Oslo',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.studio_members (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'teacher', 'student')),
  status text not null default 'active' check (status in ('invited', 'active', 'suspended')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (studio_id, user_id)
);

create index studio_members_user_status_idx
  on public.studio_members (user_id, status);
create index studio_members_studio_role_status_idx
  on public.studio_members (studio_id, role, status);

-- Create a profile for every new Auth account.
create or replace function public.handle_new_classroom_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      ''
    )
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_classroom_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_classroom on auth.users;
create trigger on_auth_user_created_classroom
  after insert on auth.users
  for each row execute function public.handle_new_classroom_user();

-- SECURITY DEFINER helpers avoid recursive RLS evaluation on studio_members.
create or replace function private.is_active_studio_member(p_studio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.studio_members sm
    where sm.studio_id = p_studio_id
      and sm.user_id = (select auth.uid())
      and sm.status = 'active'
  );
$$;

create or replace function private.is_studio_owner(p_studio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.studio_members sm
    where sm.studio_id = p_studio_id
      and sm.user_id = (select auth.uid())
      and sm.role = 'owner'
      and sm.status = 'active'
  );
$$;

revoke all on function private.is_active_studio_member(uuid) from public, anon;
revoke all on function private.is_studio_owner(uuid) from public, anon;
grant execute on function private.is_active_studio_member(uuid) to authenticated;
grant execute on function private.is_studio_owner(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.studios enable row level security;
alter table public.studio_members enable row level security;

-- Profiles: users may read and update only their own profile.
grant select, update on public.profiles to authenticated;
create policy profiles_select_self
  on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy profiles_update_self
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Studio visibility is restricted to active members.
grant select on public.studios to authenticated;
create policy studios_select_members
  on public.studios for select to authenticated
  using (private.is_active_studio_member(id));

-- A member can see their own membership; an owner can see all members of their studio.
grant select on public.studio_members to authenticated;
create policy studio_members_select_self_or_owner
  on public.studio_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_studio_owner(studio_id)
  );

-- Studio creation and owner membership are atomic; clients cannot assign their own role.
create or replace function public.create_classroom_studio(
  p_name text,
  p_timezone text default 'Europe/Oslo'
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

revoke all on function public.create_classroom_studio(text, text) from public, anon;
grant execute on function public.create_classroom_studio(text, text) to authenticated;

-- Keep updated_at consistent without trusting browser-supplied timestamps.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger studios_set_updated_at
  before update on public.studios
  for each row execute function private.set_updated_at();

comment on table public.profiles is 'Public profile fields for a Supabase Auth user; authorization is not stored here.';
comment on table public.studios is 'Tenant boundary for an independent teacher workspace.';
comment on table public.studio_members is 'Trusted user-to-studio membership and role assignments.';
