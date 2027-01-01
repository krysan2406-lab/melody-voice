-- Student accounts may update locale, but only active studio staff may
-- change the shared identity fields used by teacher profiles and avatars.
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

  return new;
end;
$$;

revoke all on function private.guard_profile_identity_fields() from public, anon, authenticated;

drop trigger if exists profiles_guard_identity_fields on public.profiles;
create trigger profiles_guard_identity_fields
before update of display_name, avatar_path on public.profiles
for each row
execute function private.guard_profile_identity_fields();
