-- Keep teacher-only notes separate from the student-readable profile.
alter table public.student_profiles drop column teacher_notes;

create table public.student_private_notes (
  id uuid primary key default gen_random_uuid(),
  student_profile_id uuid not null references public.student_profiles(id) on delete cascade,
  studio_id uuid not null references public.studios(id) on delete cascade,
  note text not null check (char_length(note) <= 10000),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index student_private_notes_profile_idx
  on public.student_private_notes (student_profile_id, created_at desc);
create index student_private_notes_studio_idx
  on public.student_private_notes (studio_id);

alter table public.student_private_notes enable row level security;
grant select, insert, update, delete on public.student_private_notes to authenticated;

create policy student_private_notes_staff_only
  on public.student_private_notes
  for all to authenticated
  using (
    private.is_studio_staff(studio_id)
    and exists (
      select 1 from public.student_profiles sp
      where sp.id = student_private_notes.student_profile_id
        and sp.studio_id = student_private_notes.studio_id
    )
  )
  with check (
    private.is_studio_staff(studio_id)
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.student_profiles sp
      where sp.id = student_private_notes.student_profile_id
        and sp.studio_id = student_private_notes.studio_id
    )
  );

create trigger student_private_notes_set_updated_at
  before update on public.student_private_notes
  for each row execute function private.set_updated_at();

create index student_profiles_member_studio_idx
  on public.student_profiles (studio_member_id, studio_id);
create index studio_invitations_invited_by_idx
  on private.studio_invitations (invited_by);
create index studio_invitations_accepted_by_idx
  on private.studio_invitations (accepted_by);

comment on table public.student_private_notes is
  'Private teacher-only notes. Students cannot read this table.';
