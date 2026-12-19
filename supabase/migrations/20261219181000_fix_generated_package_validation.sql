-- Generated columns are populated after BEFORE triggers; calculate the proposed package
-- duration directly while validating package edits.
create or replace function private.validate_lesson_package()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_used_ms bigint;
  v_reserved_ms bigint;
  v_new_total_ms bigint;
begin
  if auth.uid() is null or not private.is_studio_staff(new.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.created_by <> auth.uid() then
      raise exception 'PACKAGE_CREATOR_MISMATCH' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.student_profiles sp
      join public.studio_members sm on sm.id = sp.studio_member_id and sm.studio_id = sp.studio_id
      where sp.id = new.student_profile_id and sp.studio_id = new.studio_id
        and sm.role = 'student' and sm.status = 'active'
    ) then
      raise exception 'STUDENT_NOT_ACTIVE_IN_STUDIO' using errcode = '23514';
    end if;
  else
    if new.studio_id <> old.studio_id
      or new.student_profile_id <> old.student_profile_id
      or new.created_by <> old.created_by then
      raise exception 'PACKAGE_OWNERSHIP_FIELDS_IMMUTABLE' using errcode = '23514';
    end if;

    select coalesce(sum(case when entry_type = 'debit' then quantity_ms else -quantity_ms end),0)
      into v_used_ms from public.lesson_package_ledger where package_id = old.id;
    select coalesce(sum(duration_minutes::bigint * 60000),0)
      into v_reserved_ms from public.lessons where package_id = old.id and status = 'scheduled';

    v_new_total_ms:=new.duration_minutes::bigint*new.total_lessons::bigint*60000;
    if v_new_total_ms < v_used_ms + v_reserved_ms then
      raise exception 'PACKAGE_TOTAL_BELOW_USED_AND_RESERVED_BALANCE' using errcode = '23514';
    end if;
    if new.payment_status = 'refunded' and (v_used_ms > 0 or v_reserved_ms > 0) then
      raise exception 'PACKAGE_ALREADY_USED_OR_RESERVED_CANNOT_REFUND' using errcode = '23514';
    end if;
    if new.status <> 'active' and v_reserved_ms > 0 then
      raise exception 'PACKAGE_HAS_RESERVED_LESSONS' using errcode = '23514';
    end if;
    if new.payment_status <> 'paid' and v_reserved_ms > 0 then
      raise exception 'PACKAGE_HAS_RESERVED_LESSONS' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_lesson_package() from public,anon,authenticated;
