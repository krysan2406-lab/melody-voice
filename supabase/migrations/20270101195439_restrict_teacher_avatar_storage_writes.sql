-- Only active studio staff may create, list, or remove teacher avatar objects.
-- The bucket remains public-read so existing teacher profile images keep working.
drop policy if exists teacher_avatar_insert_own on storage.objects;
create policy teacher_avatar_insert_own
on storage.objects for insert to authenticated
with check (
  bucket_id = 'teacher-avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.studio_members sm
    where sm.user_id = (select auth.uid())
      and sm.role in ('owner', 'teacher')
      and sm.status = 'active'
  )
);

drop policy if exists teacher_avatar_select_own on storage.objects;
create policy teacher_avatar_select_own
on storage.objects for select to authenticated
using (
  bucket_id = 'teacher-avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.studio_members sm
    where sm.user_id = (select auth.uid())
      and sm.role in ('owner', 'teacher')
      and sm.status = 'active'
  )
);

drop policy if exists teacher_avatar_delete_own on storage.objects;
create policy teacher_avatar_delete_own
on storage.objects for delete to authenticated
using (
  bucket_id = 'teacher-avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.studio_members sm
    where sm.user_id = (select auth.uid())
      and sm.role in ('owner', 'teacher')
      and sm.status = 'active'
  )
);
