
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
  private.can_assign_classroom_material(
    studio_id,
    material_id,
    student_profile_id
  )
);
