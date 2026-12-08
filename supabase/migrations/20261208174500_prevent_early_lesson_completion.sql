create or replace function private.complete_teacher_lesson_impl(p_lesson_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lesson public.lessons%rowtype;
  v_package public.lesson_packages%rowtype;
  v_remaining integer;
  v_debited boolean := false;
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;

  select * into v_lesson
  from public.lessons
  where id = p_lesson_id
  for update;

  if not found then
    raise exception 'LESSON_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_lesson.teacher_user_id <> auth.uid()
    or not private.is_studio_staff(v_lesson.studio_id) then
    raise exception 'STUDIO_ACCESS_DENIED' using errcode = '42501';
  end if;

  if v_lesson.status <> 'scheduled' then
    raise exception 'LESSON_NOT_SCHEDULED' using errcode = '23514';
  end if;

  if v_lesson.starts_at > now() then
    raise exception 'LESSON_NOT_STARTED_YET' using errcode = '23514';
  end if;

  if v_lesson.package_id is not null then
    select * into v_package
    from public.lesson_packages
    where id = v_lesson.package_id
    for update;

    if not found or v_package.status <> 'active' or v_package.payment_status <> 'paid' then
      raise exception 'PACKAGE_NOT_ACTIVE_OR_PAID' using errcode = '23514';
    end if;

    select v_package.total_lessons
      - coalesce(sum(case when entry_type = 'debit' then quantity else -quantity end), 0)
      into v_remaining
      from public.lesson_package_ledger
      where package_id = v_package.id;

    if v_remaining < 1 then
      raise exception 'PACKAGE_BALANCE_EMPTY' using errcode = '23514';
    end if;

    insert into public.lesson_package_ledger (
      studio_id, package_id, lesson_id, entry_type, quantity, note, idempotency_key, created_by
    ) values (
      v_lesson.studio_id, v_package.id, v_lesson.id, 'debit', 1,
      'Lesson completed', 'lesson-complete:' || v_lesson.id::text, auth.uid()
    );

    v_remaining := v_remaining - 1;
    v_debited := true;
  end if;

  perform set_config('app.classroom_lesson_completion', 'true', true);
  update public.lessons
  set status = 'completed', completed_at = now()
  where id = v_lesson.id;

  if v_debited and v_remaining = 0 then
    update public.lesson_packages
    set status = 'completed'
    where id = v_package.id and status = 'active';
  end if;

  return jsonb_build_object(
    'lesson_id', v_lesson.id,
    'status', 'completed',
    'package_debited', v_debited,
    'remaining_lessons', v_remaining
  );
end;
$$;

revoke all on function private.complete_teacher_lesson_impl(uuid) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.complete_teacher_lesson_impl(uuid) to authenticated;
