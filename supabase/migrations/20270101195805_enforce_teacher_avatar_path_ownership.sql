-- Prevent a teacher from pointing their profile at another user's public avatar.
create or replace function private.guard_profile_identity_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and (
      new.display_name is distinct from old.display_name
      or new.avatar_path is distinct from old.avatar_path
    )
    and not exists (
      select 1
      from public.studio_members sm
      where sm.user_id = auth.uid()
        and sm.role in ('owner', 'teacher')
        and sm.status = 'active'
    )
  then
    raise exception 'PROFILE_IDENTITY_UPDATE_STAFF_ONLY'
      using errcode = '42501';
  end if;

  if new.avatar_path is distinct from old.avatar_path
    and new.avatar_path is not null
    and split_part(new.avatar_path, '/', 1) <> new.user_id::text
  then
    raise exception 'PROFILE_AVATAR_PATH_OWNER_MISMATCH'
      using errcode = '42501';
  end if;

  return new;
end;
$$;
