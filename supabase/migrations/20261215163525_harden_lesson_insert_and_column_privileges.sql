-- Keep legacy note field empty so existing SELECT and Realtime payloads remain compatible.
alter table public.lessons add constraint lessons_legacy_teacher_note_empty check (teacher_note = '');
-- Restrict new lessons at the database policy boundary.
alter policy lessons_insert_staff on public.lessons with check (
  (select private.is_studio_staff(studio_id)) and teacher_user_id = (select auth.uid())
  and created_by = (select auth.uid()) and status = 'scheduled'
  and completed_at is null and cancelled_at is null and cancelled_by is null
);
-- Defense in depth, including writes outside the Data API.
create or replace function private.guard_lesson_identity_and_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'scheduled' or new.completed_at is not null
       or new.cancelled_at is not null or new.cancelled_by is not null then
      raise exception 'NEW_LESSON_MUST_BE_SCHEDULED' using errcode = '23514';
    end if;
  else
    if new.id is distinct from old.id or new.studio_id is distinct from old.studio_id
       or new.teacher_user_id is distinct from old.teacher_user_id
       or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
      raise exception 'LESSON_IDENTITY_IMMUTABLE' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_lesson_identity_and_insert() from public, anon, authenticated;
create trigger lessons_guard_identity_and_insert before insert or update on public.lessons
for each row execute function private.guard_lesson_identity_and_insert();

-- Remove broad UPDATE grants, then grant only columns used by current app and invoker RPCs.
revoke update on public.classroom_messages from authenticated;
grant update (read_at) on public.classroom_messages to authenticated;
revoke update on public.student_profiles from authenticated;
grant update (preferred_name,phone,parent_contact,subjects,default_lesson_duration_minutes,email) on public.student_profiles to authenticated;
revoke update on public.classroom_materials from authenticated;
grant update (title,description,category,subject,is_published,share_with_all,reviewed_at,reviewed_by,updated_at) on public.classroom_materials to authenticated;
revoke update on public.lessons from authenticated;
grant update (studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,delivery_mode,location,topic,status,cancellation_reason) on public.lessons to authenticated;
revoke insert on public.lessons from authenticated;
grant insert (id,studio_id,student_profile_id,teacher_user_id,package_id,subject,starts_at,duration_minutes,delivery_mode,location,topic,status,created_by) on public.lessons to authenticated;
revoke update on public.lesson_packages from authenticated;
grant update (subject,duration_minutes,total_lessons,price_amount,currency,purchased_at,expires_at,payment_status,status) on public.lesson_packages to authenticated;
revoke update on public.profiles from authenticated;
grant update (display_name,avatar_path,locale) on public.profiles to authenticated;
-- Do not grant capabilities that bypass row policies or allow DDL-like operations.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
