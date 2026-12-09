create or replace function public.get_classroom_message_teacher_name(
  p_student_profile_id uuid,
  p_sender_user_id uuid
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_studio_id uuid;
  v_display_name text;
begin
  if auth.uid() is null or p_student_profile_id is null or p_sender_user_id is null then
    return null;
  end if;

  select sm.studio_id
    into v_studio_id
  from public.student_profiles sp
  join public.studio_members sm
    on sm.id = sp.studio_member_id
   and sm.studio_id = sp.studio_id
  where sp.id = p_student_profile_id
    and sm.user_id = auth.uid()
    and sm.role = 'student'
    and sm.status = 'active'
  limit 1;

  if v_studio_id is null then
    return null;
  end if;

  if not exists (
    select 1
    from public.studio_members staff
    join public.classroom_messages message
      on message.studio_id = staff.studio_id
     and message.student_profile_id = p_student_profile_id
     and message.sender_user_id = staff.user_id
     and message.sender_user_id <> auth.uid()
    where staff.studio_id = v_studio_id
      and staff.user_id = p_sender_user_id
      and staff.role in ('owner', 'teacher')
      and staff.status = 'active'
  ) then
    return null;
  end if;

  select nullif(btrim(profile.display_name), '')
    into v_display_name
  from public.profiles profile
  where profile.user_id = p_sender_user_id
  limit 1;

  return coalesce(v_display_name, 'Læreren din');
end;
$function$;

revoke all on function public.get_classroom_message_teacher_name(uuid, uuid) from public, anon;
grant execute on function public.get_classroom_message_teacher_name(uuid, uuid) to authenticated;
