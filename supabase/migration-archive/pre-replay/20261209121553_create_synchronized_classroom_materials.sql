create table if not exists public.classroom_materials (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  student_profile_id uuid references public.student_profiles(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  uploader_role text not null check (uploader_role in ('teacher', 'student')),
  title text not null check (char_length(btrim(title)) between 1 and 90),
  description text not null default '' check (char_length(description) <= 500),
  subject text not null default 'voice' check (subject in ('voice', 'piano', 'general')),
  category text not null default '',
  resource_type text not null check (resource_type in ('document', 'sheet_music', 'audio', 'video', 'image', 'midi', 'archive', 'exercise', 'link', 'other')),
  file_name text,
  mime_type text,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes between 1 and 52428800),
  storage_path text unique,
  external_url text,
  is_published boolean not null default false,
  share_with_all boolean not null default false,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint classroom_materials_file_or_link_check check (
    (storage_path is not null and file_name is not null and file_size_bytes is not null)
    or (external_url is not null and uploader_role = 'teacher' and resource_type = 'link')
  ),
  constraint classroom_materials_role_target_check check (
    (uploader_role = 'teacher' and student_profile_id is null)
    or (uploader_role = 'student' and student_profile_id is not null and is_published = false and share_with_all = false)
  ),
  constraint classroom_materials_storage_path_check check (
    storage_path is null or storage_path like (studio_id::text || '/' || id::text || '/%')
  )
);

create table if not exists public.classroom_material_assignments (
  studio_id uuid not null references public.studios(id) on delete cascade,
  material_id uuid not null references public.classroom_materials(id) on delete cascade,
  student_profile_id uuid not null references public.student_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (material_id, student_profile_id)
);

create index if not exists classroom_materials_studio_created_idx
  on public.classroom_materials (studio_id, created_at desc);
create index if not exists classroom_materials_student_created_idx
  on public.classroom_materials (student_profile_id, created_at desc)
  where student_profile_id is not null;
create index if not exists classroom_material_assignments_student_idx
  on public.classroom_material_assignments (student_profile_id, created_at desc);
create index if not exists classroom_material_assignments_studio_idx
  on public.classroom_material_assignments (studio_id, material_id);

alter table public.classroom_materials enable row level security;
alter table public.classroom_material_assignments enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.classroom_materials to authenticated;
grant select, insert, delete on public.classroom_material_assignments to authenticated;
revoke all on public.classroom_materials from anon;
revoke all on public.classroom_material_assignments from anon;

drop policy if exists classroom_materials_select_staff_or_student on public.classroom_materials;
create policy classroom_materials_select_staff_or_student
on public.classroom_materials for select to authenticated
using (
  private.is_studio_staff(studio_id)
  or exists (
    select 1
    from public.student_profiles sp
    join public.studio_members sm
      on sm.id = sp.studio_member_id
     and sm.studio_id = sp.studio_id
    where sp.id = classroom_materials.student_profile_id
      and sp.studio_id = classroom_materials.studio_id
      and sm.user_id = (select auth.uid())
      and sm.role = 'student'
      and sm.status = 'active'
      and classroom_materials.uploader_role = 'student'
  )
  or (
    classroom_materials.uploader_role = 'teacher'
    and classroom_materials.is_published = true
    and exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.studio_id = classroom_materials.studio_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'student'
        and sm.status = 'active'
        and (
          classroom_materials.share_with_all = true
          or exists (
            select 1
            from public.classroom_material_assignments a
            where a.material_id = classroom_materials.id
              and a.studio_id = classroom_materials.studio_id
              and a.student_profile_id = sp.id
          )
        )
    )
  )
);

drop policy if exists classroom_materials_insert_staff_or_student on public.classroom_materials;
create policy classroom_materials_insert_staff_or_student
on public.classroom_materials for insert to authenticated
with check (
  (
    uploader_role = 'teacher'
    and uploaded_by = (select auth.uid())
    and student_profile_id is null
    and private.is_studio_staff(studio_id)
  )
  or (
    uploader_role = 'student'
    and uploaded_by = (select auth.uid())
    and student_profile_id is not null
    and is_published = false
    and share_with_all = false
    and storage_path is not null
    and exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = classroom_materials.student_profile_id
        and sp.studio_id = classroom_materials.studio_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'student'
        and sm.status = 'active'
    )
  )
);

drop policy if exists classroom_materials_update_staff on public.classroom_materials;
create policy classroom_materials_update_staff
on public.classroom_materials for update to authenticated
using (private.is_studio_staff(studio_id))
with check (private.is_studio_staff(studio_id));

drop policy if exists classroom_materials_delete_staff_or_owner on public.classroom_materials;
create policy classroom_materials_delete_staff_or_owner
on public.classroom_materials for delete to authenticated
using (
  private.is_studio_staff(studio_id)
  or (
    uploader_role = 'student'
    and uploaded_by = (select auth.uid())
    and exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = classroom_materials.student_profile_id
        and sp.studio_id = classroom_materials.studio_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'student'
        and sm.status = 'active'
    )
  )
);

drop policy if exists classroom_material_assignments_select_participants on public.classroom_material_assignments;
create policy classroom_material_assignments_select_participants
on public.classroom_material_assignments for select to authenticated
using (
  private.is_studio_staff(studio_id)
  or exists (
    select 1
    from public.student_profiles sp
    join public.studio_members sm
      on sm.id = sp.studio_member_id
     and sm.studio_id = sp.studio_id
    where sp.id = classroom_material_assignments.student_profile_id
      and sp.studio_id = classroom_material_assignments.studio_id
      and sm.user_id = (select auth.uid())
      and sm.role = 'student'
      and sm.status = 'active'
  )
);

create or replace function private.can_assign_classroom_material(
  p_studio_id uuid,
  p_material_id uuid,
  p_student_profile_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.studio_members sm
      where sm.studio_id = p_studio_id
        and sm.user_id = (select auth.uid())
        and sm.role in ('owner', 'teacher')
        and sm.status = 'active'
    )
    and exists (
      select 1
      from public.classroom_materials cm
      where cm.id = p_material_id
        and cm.studio_id = p_studio_id
        and cm.uploader_role = 'teacher'
    )
    and exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = p_student_profile_id
        and sp.studio_id = p_studio_id
        and sm.role = 'student'
        and sm.status = 'active'
    );
$function$;

revoke all on function private.can_assign_classroom_material(uuid, uuid, uuid) from public, anon;
grant execute on function private.can_assign_classroom_material(uuid, uuid, uuid) to authenticated;

drop policy if exists classroom_material_assignments_insert_staff on public.classroom_material_assignments;
create policy classroom_material_assignments_insert_staff
on public.classroom_material_assignments for insert to authenticated
with check (
  private.can_assign_classroom_material(studio_id, material_id, student_profile_id)
);

drop policy if exists classroom_material_assignments_delete_staff on public.classroom_material_assignments;
create policy classroom_material_assignments_delete_staff
on public.classroom_material_assignments for delete to authenticated
using (private.is_studio_staff(studio_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('classroom-materials', 'classroom-materials', false, 52428800, null)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = null;

drop policy if exists classroom_material_storage_select on storage.objects;
create policy classroom_material_storage_select
on storage.objects for select to authenticated
using (
  bucket_id = 'classroom-materials'
  and exists (
    select 1 from public.classroom_materials cm
    where cm.storage_path = storage.objects.name
  )
);

drop policy if exists classroom_material_storage_insert on storage.objects;
create policy classroom_material_storage_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'classroom-materials'
  and exists (
    select 1 from public.classroom_materials cm
    where cm.storage_path = storage.objects.name
      and cm.uploaded_by = (select auth.uid())
  )
);

drop policy if exists classroom_material_storage_delete on storage.objects;
create policy classroom_material_storage_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'classroom-materials'
  and exists (
    select 1 from public.classroom_materials cm
    where cm.storage_path = storage.objects.name
      and (cm.uploaded_by = (select auth.uid()) or private.is_studio_staff(cm.studio_id))
  )
);

alter table public.classroom_materials replica identity full;
alter table public.classroom_material_assignments replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'classroom_materials'
  ) then
    execute 'alter publication supabase_realtime add table public.classroom_materials';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'classroom_material_assignments'
  ) then
    execute 'alter publication supabase_realtime add table public.classroom_material_assignments';
  end if;
end
$$;
