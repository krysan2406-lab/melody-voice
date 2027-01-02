create table public.teacher_locations (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  address text not null check (char_length(btrim(address)) between 1 and 300),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index teacher_locations_studio_name_address_uidx
  on public.teacher_locations (studio_id, lower(btrim(name)), lower(btrim(address)));

create index teacher_locations_studio_sort_idx
  on public.teacher_locations (studio_id, lower(name), id);

alter table public.teacher_locations enable row level security;

grant select, insert, update, delete on public.teacher_locations to authenticated;

create policy teacher_locations_select_staff
  on public.teacher_locations for select to authenticated
  using (private.is_studio_staff(studio_id));

create policy teacher_locations_insert_staff
  on public.teacher_locations for insert to authenticated
  with check (private.is_studio_staff(studio_id) and created_by = (select auth.uid()));

create policy teacher_locations_update_staff
  on public.teacher_locations for update to authenticated
  using (private.is_studio_staff(studio_id))
  with check (private.is_studio_staff(studio_id));

create policy teacher_locations_delete_staff
  on public.teacher_locations for delete to authenticated
  using (private.is_studio_staff(studio_id));
