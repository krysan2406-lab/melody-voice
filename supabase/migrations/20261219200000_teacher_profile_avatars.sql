-- Store teacher profile photos in a dedicated public bucket.
-- Public read is intentional for teacher profile imagery; writes are scoped to the
-- authenticated user's own UUID folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('teacher-avatars','teacher-avatars',true,5242880,array['image/jpeg','image/png','image/webp']::text[])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "teacher_avatar_insert_own"
on storage.objects for insert to authenticated
with check (bucket_id='teacher-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

create policy "teacher_avatar_select_own"
on storage.objects for select to authenticated
using (bucket_id='teacher-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

create policy "teacher_avatar_delete_own"
on storage.objects for delete to authenticated
using (bucket_id='teacher-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
