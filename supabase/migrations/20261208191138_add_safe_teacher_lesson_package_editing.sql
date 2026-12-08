create or replace function public.update_teacher_lesson_package(
  p_package_id uuid,
  p_subject text,
  p_duration_minutes integer,
  p_total_lessons integer,
  p_price_amount numeric,
  p_purchased_at timestamptz
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_package public.lesson_packages%rowtype;
  v_used integer;
  v_reserved integer;
  v_updated_lessons integer := 0;
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  select lp.*
  into v_package
  from public.lesson_packages lp
  where lp.id = p_package_id
    and lp.created_by = auth.uid()
    and private.is_studio_staff(lp.studio_id)
  for update;

  if not found then
    raise exception 'PACKAGE_NOT_FOUND_OR_FORBIDDEN' using errcode = '42501';
  end if;

  if p_subject not in ('voice', 'piano')
    or p_duration_minutes not in (30, 45, 60)
    or p_total_lessons not between 1 and 100
    or (p_price_amount is not null and p_price_amount < 0)
    or p_purchased_at is null then
    raise exception 'INVALID_PACKAGE_DETAILS' using errcode = '22023';
  end if;

  select coalesce(sum(case when l.entry_type = 'debit' then l.quantity else -l.quantity end), 0)
  into v_used
  from public.lesson_package_ledger l
  where l.package_id = p_package_id;

  select count(*)::integer
  into v_reserved
  from public.lessons l
  where l.package_id = p_package_id
    and l.status = 'scheduled';

  if p_total_lessons < v_used + v_reserved then
    raise exception 'PACKAGE_TOTAL_BELOW_USED_AND_RESERVED_BALANCE' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.lessons l
    where l.package_id = p_package_id
      and l.status = 'scheduled'
      and (l.teacher_user_id <> auth.uid() or l.created_by <> auth.uid())
  ) then
    raise exception 'PACKAGE_HAS_LESSONS_OWNED_BY_ANOTHER_TEACHER' using errcode = '42501';
  end if;

  update public.lesson_packages
  set subject = p_subject,
      duration_minutes = p_duration_minutes,
      total_lessons = p_total_lessons,
      price_amount = p_price_amount,
      purchased_at = p_purchased_at
  where id = p_package_id
    and studio_id = v_package.studio_id;

  update public.lessons
  set subject = p_subject,
      duration_minutes = p_duration_minutes
  where package_id = p_package_id
    and studio_id = v_package.studio_id
    and status = 'scheduled';

  get diagnostics v_updated_lessons = row_count;

  return jsonb_build_object(
    'package_id', p_package_id,
    'updated_scheduled_lessons', v_updated_lessons,
    'used_lessons', v_used,
    'reserved_lessons', v_reserved,
    'remaining_lessons', p_total_lessons - v_used
  );
end;
$function$;

revoke all on function public.update_teacher_lesson_package(uuid, text, integer, integer, numeric, timestamptz) from public, anon;
grant execute on function public.update_teacher_lesson_package(uuid, text, integer, integer, numeric, timestamptz) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lessons') then
    alter publication supabase_realtime add table public.lessons;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lesson_packages') then
    alter publication supabase_realtime add table public.lesson_packages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lesson_package_ledger') then
    alter publication supabase_realtime add table public.lesson_package_ledger;
  end if;
end $$;
