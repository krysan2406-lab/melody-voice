-- Return only the active teacher avatar path for the authenticated student's studio.
-- The client cannot read another user's profiles row because profiles RLS is self-only.
create or replace function public.get_student_teacher_avatar_path(p_studio_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select teacher_profile.avatar_path
  from public.studio_members as student_member
  join public.studios as studio
    on studio.id = student_member.studio_id
  join lateral (
    select staff_member.user_id
    from public.studio_members as staff_member
    where staff_member.studio_id = student_member.studio_id
      and staff_member.role in ('owner', 'teacher')
      and staff_member.status = 'active'
    order by
      (staff_member.user_id = studio.created_by) desc,
      staff_member.created_at asc,
      staff_member.user_id
    limit 1
  ) as active_teacher on true
  join public.profiles as teacher_profile
    on teacher_profile.user_id = active_teacher.user_id
  where student_member.user_id = (select auth.uid())
    and student_member.studio_id = p_studio_id
    and student_member.role = 'student'
    and student_member.status = 'active'
  limit 1;
$function$;

revoke all on function public.get_student_teacher_avatar_path(uuid) from public;
revoke all on function public.get_student_teacher_avatar_path(uuid) from anon;
grant execute on function public.get_student_teacher_avatar_path(uuid) to authenticated;

comment on function public.get_student_teacher_avatar_path(uuid) is
  'Returns only the active teacher avatar path for the authenticated student''s active studio membership.';
