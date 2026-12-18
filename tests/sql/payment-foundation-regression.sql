-- Regression checks for the secure payment foundation.
-- Run after a clean local migration replay; no fixture rows or live payment calls required.

do $$
declare
  v_table text;
  v_rls_enabled boolean;
begin
  foreach v_table in array array[
    'teacher_payment_accounts',
    'teacher_subscriptions',
    'lesson_payment_orders'
  ] loop
    select c.relrowsecurity into v_rls_enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = v_table and c.relkind = 'r';

    if coalesce(v_rls_enabled, false) is not true then
      raise exception 'RLS is not enabled on public.%', v_table;
    end if;
  end loop;

  if not (select c.relrowsecurity
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'private' and c.relname = 'payment_webhook_events') then
    raise exception 'RLS is not enabled on private.payment_webhook_events';
  end if;

  if not (select c.relrowsecurity
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'private' and c.relname = 'platform_fee_settings') then
    raise exception 'RLS is not enabled on private.platform_fee_settings';
  end if;

  if has_table_privilege('authenticated', 'public.teacher_payment_accounts', 'INSERT')
     or has_table_privilege('authenticated', 'public.teacher_payment_accounts', 'UPDATE')
     or has_table_privilege('authenticated', 'public.teacher_payment_accounts', 'DELETE') then
    raise exception 'Authenticated clients must not write teacher_payment_accounts';
  end if;

  if has_table_privilege('authenticated', 'public.teacher_subscriptions', 'INSERT')
     or has_table_privilege('authenticated', 'public.teacher_subscriptions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.teacher_subscriptions', 'DELETE') then
    raise exception 'Authenticated clients must not write teacher_subscriptions';
  end if;

  if has_table_privilege('authenticated', 'public.lesson_payment_orders', 'INSERT')
     or has_table_privilege('authenticated', 'public.lesson_payment_orders', 'UPDATE')
     or has_table_privilege('authenticated', 'public.lesson_payment_orders', 'DELETE') then
    raise exception 'Authenticated clients must not write lesson_payment_orders';
  end if;

  if has_column_privilege('authenticated', 'public.teacher_payment_accounts', 'stripe_account_id', 'SELECT')
     or has_column_privilege('authenticated', 'public.teacher_subscriptions', 'stripe_subscription_id', 'SELECT')
     or has_column_privilege('authenticated', 'public.lesson_payment_orders', 'stripe_payment_intent_id', 'SELECT')
     or has_column_privilege('authenticated', 'public.lesson_payment_orders', 'stripe_account_id', 'SELECT') then
    raise exception 'Stripe provider identifiers must not be selectable by authenticated clients';
  end if;

  if not has_column_privilege('authenticated', 'public.lesson_payment_orders', 'status', 'SELECT')
     or not has_column_privilege('authenticated', 'public.teacher_payment_accounts', 'onboarding_status', 'SELECT')
     or not has_column_privilege('authenticated', 'public.teacher_subscriptions', 'plan_key', 'SELECT') then
    raise exception 'Expected safe payment status columns are not selectable';
  end if;

  if has_table_privilege('authenticated', 'private.payment_webhook_events', 'SELECT')
     or has_table_privilege('authenticated', 'private.platform_fee_settings', 'SELECT') then
    raise exception 'Private webhook and fee tables must not be readable by authenticated clients';
  end if;

  if not has_table_privilege('service_role', 'private.payment_webhook_events', 'SELECT')
     or not has_table_privilege('service_role', 'private.platform_fee_settings', 'SELECT')
     or not has_table_privilege('service_role', 'public.lesson_payment_orders', 'INSERT')
     or not has_table_privilege('service_role', 'public.lesson_payment_orders', 'UPDATE') then
    raise exception 'Service role is missing required payment backend privileges';
  end if;

  if (select fee_basis_points
      from private.platform_fee_settings
      where setting_key = 'student_package') <> 0 then
    raise exception 'Student package platform fee must start at zero basis points';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'lesson_packages_guard_payment_fields'
      and tgrelid = 'public.lesson_packages'::regclass
      and not tgisinternal
  ) then
    raise exception 'Lesson package Stripe payment-state guard trigger is missing';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'lesson_payment_orders_validate_insert'
      and tgrelid = 'public.lesson_payment_orders'::regclass
      and not tgisinternal
  ) then
    raise exception 'Lesson payment order validation trigger is missing';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'lesson_payment_orders_one_open_per_package_uidx'
  ) then
    raise exception 'One-open-payment-order-per-package index is missing';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'lesson_payment_orders_one_settled_per_package_uidx'
  ) then
    raise exception 'One-settled-payment-order-per-package index is missing';
  end if;
end;
$$;

select 'payment foundation regression checks passed' as result;
