-- Student records and secure invitation storage.
-- Invitation tokens are hashed and never exposed to browser clients.

alter table public.studio_members
  add constraint studio_members_id_studio_id_unique unique (id, studio_id);

create or replace function private.is_studio_staff(p_studio_id uuid)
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
      and sm.role in ('owner', 'teacher')
      and sm.status = 'active'
  );
$$;

revoke all on function private.is_studio_staff(uuid) from public, anon;
grant execute on function private.is_studio_staff(uuid) to authenticated;

create table public.student_profiles (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  studio_member_id uuid not null unique,
  preferred_name text not null default '' check (char_length(preferred_name) <= 120),
  phone text check (phone is null or char_length(phone) <= 40),
  parent_contact text check (parent_contact is null or char_length(parent_contact) <= 160),
  teacher_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_profiles_member_studio_fkey
    foreign key (studio_member_id, studio_id)
    references public.studio_members (id, studio_id)
    on delete cascade
);

create index student_profiles_studio_idx on public.student_profiles (studio_id);

alter table public.student_profiles enable row level security;
grant select on public.student_profiles to authenticated;
grant insert, update, delete on public.student_profiles to authenticated;

create policy student_profiles_select_self_or_staff
  on public.student_profiles
  for select to authenticated
  using (
    exists (
      select 1
      from public.studio_members sm
      where sm.id = student_profiles.studio_member_id
        and sm.studio_id = student_profiles.studio_id
        and sm.status = 'active'
        and (
          sm.user_id = (select auth.uid())
          or private.is_studio_staff(student_profiles.studio_id)
        )
    )
  );

create policy student_profiles_insert_staff
  on public.student_profiles
  for insert to authenticated
  with check (
    private.is_studio_staff(studio_id)
    and exists (
      select 1
      from public.studio_members sm
      where sm.id = student_profiles.studio_member_id
        and sm.studio_id = student_profiles.studio_id
        and sm.role = 'student'
        and sm.status = 'active'
    )
  );

create policy student_profiles_update_staff
  on public.student_profiles
  for update to authenticated
  using (private.is_studio_staff(studio_id))
  with check (
    private.is_studio_staff(studio_id)
    and exists (
      select 1
      from public.studio_members sm
      where sm.id = student_profiles.studio_member_id
        and sm.studio_id = student_profiles.studio_id
        and sm.role = 'student'
        and sm.status = 'active'
    )
  );

create policy student_profiles_delete_staff
  on public.student_profiles
  for delete to authenticated
  using (private.is_studio_staff(studio_id));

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

create trigger student_profiles_set_updated_at
  before update on public.student_profiles
  for each row execute function private.set_updated_at();

-- Invitation records are private: only trusted Edge Functions using the
-- service role may create, inspect, accept, expire, or revoke invitations.
create table private.studio_invitations (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  invited_email text not null check (
    char_length(invited_email) between 3 and 320
    and invited_email = lower(trim(invited_email))
  ),
  role text not null default 'student' check (role = 'student'),
  token_hash bytea not null unique,
  invited_by uuid not null references auth.users(id) on delete restrict,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at),
  check (accepted_at is null or revoked_at is null)
);

create index studio_invitations_studio_email_idx
  on private.studio_invitations (studio_id, invited_email);
create index studio_invitations_expiry_idx
  on private.studio_invitations (expires_at)
  where accepted_at is null and revoked_at is null;

revoke all on table private.studio_invitations from public, anon, authenticated;
comment on table public.student_profiles is
  'Studio-specific student details; access is restricted to the student and active studio staff.';
comment on table private.studio_invitations is
  'Private invitation records; raw invitation tokens must never be stored or exposed.';

-- The hosted private invitation table has RLS enabled. Explicitly reproduce
-- that setting on fresh databases as well; no API policies are added.
alter table private.studio_invitations enable row level security;
