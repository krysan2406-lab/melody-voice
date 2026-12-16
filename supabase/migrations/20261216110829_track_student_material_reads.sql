create table public.student_material_reads (
  student_profile_id uuid not null references public.student_profiles(id) on delete cascade,
  material_id uuid not null references public.classroom_materials(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (student_profile_id, material_id)
);
create index student_material_reads_material_idx on public.student_material_reads(material_id);
alter table public.student_material_reads enable row level security;
revoke all on public.student_material_reads from public, anon, authenticated;
grant select, insert (student_profile_id, material_id) on public.student_material_reads to authenticated;

create policy student_material_reads_select_own
on public.student_material_reads for select to authenticated
using (exists (
  select 1 from public.student_profiles sp
  join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
  where sp.id = student_material_reads.student_profile_id
    and sm.user_id = (select auth.uid()) and sm.role = 'student' and sm.status = 'active'
));

create policy student_material_reads_insert_own_shared
on public.student_material_reads for insert to authenticated
with check (exists (
  select 1 from public.student_profiles sp
  join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
  join public.classroom_materials m on m.studio_id = sp.studio_id and m.id = student_material_reads.material_id
  where sp.id = student_material_reads.student_profile_id
    and sm.user_id = (select auth.uid()) and sm.role = 'student' and sm.status = 'active'
    and m.uploader_role = 'teacher' and m.is_published
    and (m.share_with_all or exists (
      select 1 from public.classroom_material_assignments a
      where a.material_id = m.id and a.studio_id = sp.studio_id and a.student_profile_id = sp.id
    ))
));

alter publication supabase_realtime add table public.student_material_reads;
