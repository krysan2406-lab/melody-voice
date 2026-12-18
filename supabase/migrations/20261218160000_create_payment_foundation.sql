-- Payment foundation for Melody Voice Classroom.
-- This migration creates storage and access boundaries only.
-- Stripe secrets, payment calls and live charges are intentionally out of scope.

alter table public.lesson_packages
  add column payment_source text not null default 'manual'
  check (payment_source in ('manual', 'stripe'));

alter table public.lesson_packages
  add constraint lesson_packages_payment_scope_key
  unique (id, studio_id, student_profile_id);

comment on column public.lesson_packages.payment_source is
  'Authoritative payment origin. Browser writes are always manual; Stripe writes require the service role.';

create or replace function private.guard_lesson_package_payment_fields()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_jwt_role text := coalesce((select auth.jwt() ->> 'role'), '');
begin
  -- Only trusted server-side operations may set or change Stripe-originated payment state.
  if v_jwt_role = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- A browser may create a package as manually paid (cash/bank transfer),
    -- but it cannot claim that the payment was confirmed by Stripe.
    new.payment_source := 'manual';
    return new;
  end if;

  if old.payment_source = 'stripe' then
    if new.payment_status is distinct from old.payment_status then
      raise exception 'STRIPE_PAYMENT_STATE_SERVER_MANAGED'
        using errcode = '42501';
    end if;

    -- Preserve Stripe's confirmed purchase timestamp and source when the teacher
    -- edits unrelated package details in the existing package editor.
    new.payment_source := 'stripe';
    new.purchased_at := old.purchased_at;
  else
    new.payment_source := 'manual';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_lesson_package_payment_fields() from public, anon, authenticated;

create trigger lesson_packages_guard_payment_fields
  before insert or update on public.lesson_packages
  for each row execute function private.guard_lesson_package_payment_fields();

comment on function private.guard_lesson_package_payment_fields() is
  'Prevents browser clients from claiming or changing Stripe-confirmed package payment state while preserving manual payment registration.';

create table public.teacher_payment_accounts (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null unique references public.studios(id) on delete restrict,
  stripe_account_id text not null unique,
  onboarding_status text not null default 'pending'
    check (onboarding_status in ('pending', 'in_progress', 'enabled', 'restricted', 'disabled')),
  country_code text not null default 'NO'
    check (country_code ~ '^[A-Z]{2}$'),
  default_currency text not null default 'NOK'
    check (default_currency ~ '^[A-Z]{3}$'),
  charges_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  details_submitted boolean not null default false,
  requirements_due_count integer not null default 0
    check (requirements_due_count >= 0),
  disabled_reason text null
    check (disabled_reason is null or char_length(disabled_reason) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teacher_payment_accounts_id_studio_key unique (id, studio_id)
);

create table public.teacher_subscriptions (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null unique references public.studios(id) on delete restrict,
  stripe_customer_id text null unique,
  stripe_subscription_id text null unique,
  stripe_price_id text null,
  plan_key text not null check (plan_key in ('starter', 'studio', 'pro')),
  status text not null default 'incomplete'
    check (status in (
      'incomplete', 'incomplete_expired', 'trialing', 'active',
      'past_due', 'canceled', 'unpaid', 'paused'
    )),
  current_period_start timestamptz null,
  current_period_end timestamptz null,
  trial_end timestamptz null,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teacher_subscriptions_period_check check (
    current_period_start is null
    or current_period_end is null
    or current_period_end >= current_period_start
  )
);

create table public.lesson_payment_orders (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  student_profile_id uuid not null,
  lesson_package_id uuid not null,
  teacher_payment_account_id uuid not null,
  -- Snapshot the connected account used for this specific charge. A teacher may
  -- reconnect a different account later; old webhook events still need context.
  stripe_account_id text not null,
  stripe_checkout_session_id text null,
  stripe_payment_intent_id text null,
  stripe_charge_id text null,
  idempotency_key text not null unique
    check (char_length(idempotency_key) between 1 and 255),
  status text not null default 'pending'
    check (status in (
      'pending', 'processing', 'paid', 'failed', 'cancelled', 'expired',
      'partially_refunded', 'refunded'
    )),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  application_fee_minor bigint not null default 0
    check (application_fee_minor >= 0 and application_fee_minor <= amount_minor),
  refunded_minor bigint not null default 0
    check (refunded_minor >= 0 and refunded_minor <= amount_minor),
  payment_method_type text null
    check (payment_method_type in ('card', 'apple_pay', 'google_pay')),
  failure_code text null
    check (failure_code is null or char_length(failure_code) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz null,
  refunded_at timestamptz null,
  constraint lesson_payment_orders_package_scope_fk
    foreign key (lesson_package_id, studio_id, student_profile_id)
    references public.lesson_packages (id, studio_id, student_profile_id)
    on delete restrict,
  constraint lesson_payment_orders_teacher_account_scope_fk
    foreign key (teacher_payment_account_id, studio_id)
    references public.teacher_payment_accounts (id, studio_id)
    on delete restrict
);

create unique index lesson_payment_orders_checkout_session_uidx
  on public.lesson_payment_orders (stripe_checkout_session_id)
  where stripe_checkout_session_id is not null;

create unique index lesson_payment_orders_payment_intent_uidx
  on public.lesson_payment_orders (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

create unique index lesson_payment_orders_one_open_per_package_uidx
  on public.lesson_payment_orders (lesson_package_id)
  where status in ('pending', 'processing');

create unique index lesson_payment_orders_one_settled_per_package_uidx
  on public.lesson_payment_orders (lesson_package_id)
  where status in ('paid', 'partially_refunded', 'refunded');

create index lesson_payment_orders_studio_created_idx
  on public.lesson_payment_orders (studio_id, created_at desc);

create index lesson_payment_orders_student_created_idx
  on public.lesson_payment_orders (student_profile_id, created_at desc);

create or replace function private.validate_lesson_payment_order()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.status <> 'pending' then
    raise exception 'PAYMENT_ORDER_MUST_START_PENDING'
      using errcode = '23514';
  end if;

  if not exists (
    select 1
    from public.lesson_packages lp
    join public.teacher_payment_accounts tpa
      on tpa.id = new.teacher_payment_account_id
     and tpa.studio_id = new.studio_id
     and tpa.stripe_account_id = new.stripe_account_id
    where lp.id = new.lesson_package_id
      and lp.studio_id = new.studio_id
      and lp.student_profile_id = new.student_profile_id
      and lp.status = 'active'
      and lp.payment_status = 'unpaid'
      and lp.payment_source = 'stripe'
      and lp.price_amount is not null
      and lp.price_amount > 0
      and round(lp.price_amount * 100)::bigint = new.amount_minor
      and upper(lp.currency) = new.currency
      and tpa.charges_enabled
    ) then
    raise exception 'PAYMENT_ORDER_PACKAGE_OR_CONNECTED_ACCOUNT_MISMATCH'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function private.validate_lesson_payment_order() from public, anon, authenticated;

create trigger lesson_payment_orders_validate_insert
  before insert on public.lesson_payment_orders
  for each row execute function private.validate_lesson_payment_order();

create table private.payment_webhook_events (
  event_id text primary key,
  event_type text not null,
  stripe_account_id text null,
  livemode boolean not null default false,
  processing_status text not null default 'received'
    check (processing_status in ('received', 'processing', 'processed', 'failed', 'ignored')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  received_at timestamptz not null default now(),
  processed_at timestamptz null,
  last_error text null
    check (last_error is null or char_length(last_error) <= 500)
);

create index payment_webhook_events_status_received_idx
  on private.payment_webhook_events (processing_status, received_at);

create table private.platform_fee_settings (
  setting_key text primary key,
  fee_basis_points integer not null default 0
    check (fee_basis_points between 0 and 10000),
  updated_at timestamptz not null default now(),
  constraint platform_fee_settings_student_package_key
    check (setting_key = 'student_package')
);

insert into private.platform_fee_settings (setting_key, fee_basis_points)
values ('student_package', 0)
on conflict (setting_key) do nothing;

create trigger teacher_payment_accounts_set_updated_at
  before update on public.teacher_payment_accounts
  for each row execute function private.set_updated_at();

create trigger teacher_subscriptions_set_updated_at
  before update on public.teacher_subscriptions
  for each row execute function private.set_updated_at();

create trigger lesson_payment_orders_set_updated_at
  before update on public.lesson_payment_orders
  for each row execute function private.set_updated_at();

-- Every exposed public table has RLS enabled. Client access is read-only and
-- column-scoped; Stripe object IDs and all write paths remain server-only.
alter table public.teacher_payment_accounts enable row level security;
alter table public.teacher_subscriptions enable row level security;
alter table public.lesson_payment_orders enable row level security;
alter table private.payment_webhook_events enable row level security;
alter table private.platform_fee_settings enable row level security;

revoke all on public.teacher_payment_accounts from public, anon, authenticated;
revoke all on public.teacher_subscriptions from public, anon, authenticated;
revoke all on public.lesson_payment_orders from public, anon, authenticated;

grant select (
  id, studio_id, onboarding_status, country_code, default_currency,
  charges_enabled, payouts_enabled, details_submitted, requirements_due_count,
  disabled_reason, created_at, updated_at
) on public.teacher_payment_accounts to authenticated;

grant select (
  id, studio_id, plan_key, status, current_period_start, current_period_end,
  trial_end, cancel_at_period_end, created_at, updated_at
) on public.teacher_subscriptions to authenticated;

grant select (
  id, studio_id, student_profile_id, lesson_package_id, status,
  amount_minor, currency, application_fee_minor, refunded_minor,
  payment_method_type, failure_code, created_at, updated_at, paid_at, refunded_at
) on public.lesson_payment_orders to authenticated;

create policy teacher_payment_accounts_select_owner
  on public.teacher_payment_accounts
  for select to authenticated
  using ((select private.is_studio_owner(studio_id)));

create policy teacher_subscriptions_select_owner
  on public.teacher_subscriptions
  for select to authenticated
  using ((select private.is_studio_owner(studio_id)));

create policy lesson_payment_orders_select_staff_or_student
  on public.lesson_payment_orders
  for select to authenticated
  using (
    (select private.is_studio_staff(studio_id))
    or exists (
      select 1
      from public.student_profiles sp
      join public.studio_members sm
        on sm.id = sp.studio_member_id
       and sm.studio_id = sp.studio_id
      where sp.id = lesson_payment_orders.student_profile_id
        and sp.studio_id = lesson_payment_orders.studio_id
        and sm.user_id = (select auth.uid())
        and sm.role = 'student'
        and sm.status = 'active'
    )
  );

-- Provider identifiers, webhook inbox and fee configuration are never exposed
-- to anon/authenticated clients. Edge Functions use a server-only service role.
revoke all on schema private from public, anon;
grant usage on schema private to service_role;

revoke all on private.payment_webhook_events from public, anon, authenticated;
revoke all on private.platform_fee_settings from public, anon, authenticated;
grant all on private.payment_webhook_events to service_role;
grant all on private.platform_fee_settings to service_role;

grant all on public.teacher_payment_accounts to service_role;
grant all on public.teacher_subscriptions to service_role;
grant all on public.lesson_payment_orders to service_role;

grant select on public.teacher_payment_accounts to service_role;
grant select on public.teacher_subscriptions to service_role;
grant select on public.lesson_payment_orders to service_role;

comment on table public.teacher_payment_accounts is
  'Stripe Connect account state per studio. Stripe account identifiers are server-only.';
comment on table public.teacher_subscriptions is
  'Current Stripe Billing subscription state per studio. Provider identifiers are server-only.';
comment on table public.lesson_payment_orders is
  'Student payments for teacher lesson packages. Orders are written only by trusted server-side payment functions.';
comment on table private.payment_webhook_events is
  'Minimal idempotency inbox for verified Stripe webhooks; raw payloads and card data are not stored.';
comment on table private.platform_fee_settings is
  'Server-only platform fee configuration. Student package commission starts at zero basis points.';
