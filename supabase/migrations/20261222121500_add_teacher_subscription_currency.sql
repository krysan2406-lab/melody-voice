-- Persist the billing currency chosen at Checkout so changing the interface language
-- never changes how an existing subscription is displayed or managed.
alter table public.teacher_subscriptions
  add column if not exists currency text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'teacher_subscriptions_currency_check'
      and conrelid = 'public.teacher_subscriptions'::regclass
  ) then
    alter table public.teacher_subscriptions
      add constraint teacher_subscriptions_currency_check
      check (currency is null or currency in ('nok', 'eur'));
  end if;
end;
$$;

-- All subscriptions created by the previous Checkout implementation were billed in NOK.
update public.teacher_subscriptions
set currency = 'nok'
where stripe_subscription_id is not null
  and currency is null;

comment on column public.teacher_subscriptions.currency is
  'Stripe billing currency for the active/most recent teacher subscription (nok or eur); null during card-free trial.';
