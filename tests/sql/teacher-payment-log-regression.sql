-- Regression checks for the teacher-entered payment log.
-- Run after a clean local migration replay; no live payments or fixture data required.

do $$
declare
  v_table text;
  v_rls boolean;
begin
  foreach v_table in array array[
    'teacher_payment_records',
    'teacher_payment_record_events',
    'teacher_payment_log_acceptances'
  ] loop
    select c.relrowsecurity into v_rls
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname=v_table and c.relkind='r';
    if coalesce(v_rls,false) is not true then
      raise exception 'RLS is not enabled on public.%',v_table;
    end if;
  end loop;

  if not has_table_privilege('authenticated','public.teacher_payment_records','SELECT')
     or not has_table_privilege('authenticated','public.teacher_payment_records','INSERT')
     or not has_table_privilege('authenticated','public.teacher_payment_records','UPDATE')
     or has_table_privilege('authenticated','public.teacher_payment_records','DELETE') then
    raise exception 'Teacher payment records must be select/insert/update only for authenticated clients';
  end if;

  if has_table_privilege('authenticated','public.teacher_payment_record_events','SELECT')
     or has_table_privilege('authenticated','public.teacher_payment_record_events','INSERT')
     or has_table_privilege('authenticated','public.teacher_payment_record_events','UPDATE')
     or has_table_privilege('authenticated','public.teacher_payment_record_events','DELETE') then
    raise exception 'Payment record audit history must not be directly accessible to authenticated clients';
  end if;

  if not has_table_privilege('authenticated','public.teacher_payment_log_acceptances','SELECT')
     or not has_table_privilege('authenticated','public.teacher_payment_log_acceptances','INSERT')
     or has_table_privilege('authenticated','public.teacher_payment_log_acceptances','UPDATE')
     or has_table_privilege('authenticated','public.teacher_payment_log_acceptances','DELETE') then
    raise exception 'Terms acceptance must be append-only for authenticated clients';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='teacher_payment_records'
      and policyname='teacher_payment_records_select_staff'
      and cmd='SELECT' and roles @> array['authenticated']::name[]
  ) then
    raise exception 'Teacher payment record studio-scoped SELECT policy is missing';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='teacher_payment_records'
      and policyname='teacher_payment_records_insert_staff'
      and cmd='INSERT' and roles @> array['authenticated']::name[]
  ) then
    raise exception 'Teacher payment record studio-scoped INSERT policy is missing';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='teacher_payment_log_acceptances'
      and policyname='teacher_payment_log_acceptances_insert_own'
      and cmd='INSERT'
  ) then
    raise exception 'Teacher payment log acceptance policy is missing';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.teacher_payment_log_acceptances'::regclass
      and tgname='teacher_payment_log_acceptances_guard' and not tgisinternal
  ) then
    raise exception 'Teacher payment log acceptance guard trigger is missing';
  end if;

  if position('new.id is distinct from old.id' in pg_get_functiondef(
       'private.guard_teacher_payment_record()'::regprocedure
     )) = 0 then
    raise exception 'Teacher payment log record ID must be immutable';
  end if;

  if position('new.accepted_at := now()' in pg_get_functiondef(
       'private.guard_teacher_payment_log_acceptance()'::regprocedure
     )) = 0 then
    raise exception 'Terms acceptance timestamp must be database-generated';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.teacher_payment_records'::regclass
      and tgname='teacher_payment_records_guard' and not tgisinternal
  ) then
    raise exception 'Teacher payment record guard trigger is missing';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.teacher_payment_records'::regclass
      and tgname='teacher_payment_records_audit' and not tgisinternal
  ) then
    raise exception 'Teacher payment record audit trigger is missing';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname='audit_teacher_payment_record'
      and p.prosecdef is true
  ) then
    raise exception 'Private SECURITY DEFINER audit trigger function is missing';
  end if;

  if has_function_privilege('authenticated','private.audit_teacher_payment_record()','EXECUTE') then
    raise exception 'Authenticated clients must not execute the audit trigger function directly';
  end if;

  if position('teacher_payment_log_acceptances' in pg_get_functiondef(
       'private.guard_teacher_payment_record()'::regprocedure
     )) = 0
     or position('draft-2026-12-18-v1' in pg_get_functiondef(
       'private.guard_teacher_payment_record()'::regprocedure
     )) = 0 then
    raise exception 'Teacher payment log writes must require accepted terms at database level';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.teacher_payment_records'::regclass
      and conname='teacher_payment_records_student_scope_fk'
  ) then
    raise exception 'Teacher payment record student/studio composite FK is missing';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.teacher_payment_records'::regclass
      and conname='teacher_payment_records_currency_check'
      and pg_get_constraintdef(oid) like '%NOK%'
      and pg_get_constraintdef(oid) like '%UAH%'
  ) then
    raise exception 'Teacher payment record currency allow-list is missing';
  end if;

  if position('new.id := gen_random_uuid()' in pg_get_functiondef(
       'private.guard_teacher_payment_record()'::regprocedure
     )) = 0
     or position('new.voided_at := null' in pg_get_functiondef(
       'private.guard_teacher_payment_record()'::regprocedure
     )) = 0 then
    raise exception 'Client must not choose record identity or initial void state';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.teacher_payment_records'::regclass
      and conname='teacher_payment_records_amount_check'
  ) then
    raise exception 'Teacher payment record positive amount check is missing';
  end if;
end;
$$;

select 'teacher payment log regression checks passed' as result;
