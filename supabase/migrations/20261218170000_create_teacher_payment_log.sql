-- Teacher-entered payment log. No payment provider integration is created here.
-- All values are self-reported by the studio's authenticated teaching staff.

alter table public.student_profiles
  add constraint student_profiles_id_studio_key unique (id, studio_id);

create table public.teacher_payment_records (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  student_profile_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'NOK' check (currency in ('NOK', 'EUR', 'USD', 'GBP', 'SEK', 'DKK', 'UAH')),
  received_on date not null default current_date,
  payment_method text not null default 'unspecified'
    check (payment_method in ('cash', 'bank_transfer', 'vipps', 'card_other', 'other', 'unspecified')),
  note text null check (note is null or char_length(note) <= 500),
  recorded_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  updated_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  voided_at timestamptz null,
  voided_by uuid null references auth.users(id) on delete restrict,
  void_reason text null check (void_reason is null or char_length(void_reason) <= 500),
  constraint teacher_payment_records_student_scope_fk
    foreign key (student_profile_id, studio_id)
    references public.student_profiles (id, studio_id)
    on delete restrict,
  constraint teacher_payment_records_void_consistency check (
    (voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null)
  )
);

create index teacher_payment_records_studio_received_idx
  on public.teacher_payment_records (studio_id, received_on desc, created_at desc);
create index teacher_payment_records_student_received_idx
  on public.teacher_payment_records (student_profile_id, received_on desc);
create index teacher_payment_records_active_currency_idx
  on public.teacher_payment_records (studio_id, currency, received_on desc)
  where voided_at is null;

create table public.teacher_payment_record_events (
  id bigint generated always as identity primary key,
  record_id uuid not null,
  studio_id uuid not null references public.studios(id) on delete restrict,
  actor_user_id uuid null references auth.users(id) on delete set null,
  operation text not null check (operation in ('INSERT', 'UPDATE')),
  before_values jsonb null,
  after_values jsonb not null,
  created_at timestamptz not null default now()
);

create index teacher_payment_record_events_record_created_idx
  on public.teacher_payment_record_events (record_id, created_at desc);
create index teacher_payment_record_events_studio_created_idx
  on public.teacher_payment_record_events (studio_id, created_at desc);

create or replace function private.guard_teacher_payment_record()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'TEACHER_PAYMENT_LOG_AUTH_REQUIRED'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if not (select private.is_studio_staff(new.studio_id)) then
      raise exception 'TEACHER_PAYMENT_LOG_STUDIO_ACCESS_DENIED'
        using errcode = '42501';
    end if;

    if not exists (
      select 1
      from public.teacher_payment_log_acceptances acceptance
      where acceptance.studio_id = new.studio_id
        and acceptance.user_id = (select auth.uid())
        and acceptance.feature_key = 'teacher_payment_log'
        and acceptance.terms_version = 'draft-2026-12-18-v1'
    ) then
      raise exception 'TEACHER_PAYMENT_LOG_TERMS_NOT_ACCEPTED'
        using errcode = '42501';
    end if;

    -- Never trust client-supplied identifiers, timestamps or initial void state.
    new.id := gen_random_uuid();
    new.recorded_by := (select auth.uid());
    new.updated_by := (select auth.uid());
    new.created_at := now();
    new.updated_at := now();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;

    if not exists (
      select 1
      from public.student_profiles sp
      where sp.id = new.student_profile_id
        and sp.studio_id = new.studio_id
    ) then
      raise exception 'TEACHER_PAYMENT_LOG_STUDENT_STUDIO_MISMATCH'
        using errcode = '23503';
    end if;

    return new;
  end if;

  if new.id is distinct from old.id
     or new.studio_id is distinct from old.studio_id
     or new.recorded_by is distinct from old.recorded_by
     or new.created_at is distinct from old.created_at then
    raise exception 'TEACHER_PAYMENT_LOG_IDENTITY_FIELDS_IMMUTABLE'
      using errcode = '42501';
  end if;

  if not (select private.is_studio_staff(old.studio_id)) then
    raise exception 'TEACHER_PAYMENT_LOG_STUDIO_ACCESS_DENIED'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.teacher_payment_log_acceptances acceptance
    where acceptance.studio_id = old.studio_id
      and acceptance.user_id = (select auth.uid())
      and acceptance.feature_key = 'teacher_payment_log'
      and acceptance.terms_version = 'draft-2026-12-18-v1'
  ) then
    raise exception 'TEACHER_PAYMENT_LOG_TERMS_NOT_ACCEPTED'
      using errcode = '42501';
  end if;

  if old.voided_at is not null then
    raise exception 'TEACHER_PAYMENT_LOG_VOIDED_RECORD_IMMUTABLE'
      using errcode = '42501';
  end if;

  if new.voided_at is not null then
    if nullif(btrim(coalesce(new.void_reason, '')), '') is null then
      raise exception 'TEACHER_PAYMENT_LOG_VOID_REASON_REQUIRED'
        using errcode = '23514';
    end if;
    new.voided_at := now();
    new.voided_by := (select auth.uid());
  else
    new.voided_by := null;
    new.void_reason := null;
  end if;

  new.updated_by := (select auth.uid());
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function private.guard_teacher_payment_record() from public, anon, authenticated;

create trigger teacher_payment_records_guard
  before insert or update on public.teacher_payment_records
  for each row execute function private.guard_teacher_payment_record();

create or replace function private.audit_teacher_payment_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_before jsonb;
  v_after jsonb;
begin
  if tg_op = 'UPDATE' then
    v_before := jsonb_build_object(
      'student_profile_id', old.student_profile_id,
      'amount', old.amount,
      'currency', old.currency,
      'received_on', old.received_on,
      'payment_method', old.payment_method,
      'voided_at', old.voided_at
    );
  end if;

  v_after := jsonb_build_object(
    'student_profile_id', new.student_profile_id,
    'amount', new.amount,
    'currency', new.currency,
    'received_on', new.received_on,
    'payment_method', new.payment_method,
    'voided_at', new.voided_at
  );

  insert into public.teacher_payment_record_events (
    record_id, studio_id, actor_user_id, operation, before_values, after_values
  ) values (
    new.id, new.studio_id, (select auth.uid()), tg_op, v_before, v_after
  );

  return new;
end;
$function$;

revoke all on function private.audit_teacher_payment_record() from public, anon, authenticated;

create trigger teacher_payment_records_audit
  after insert or update on public.teacher_payment_records
  for each row execute function private.audit_teacher_payment_record();

create table public.teacher_payment_log_acceptances (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  feature_key text not null default 'teacher_payment_log'
    check (feature_key = 'teacher_payment_log'),
  terms_version text not null check (char_length(terms_version) between 1 and 80),
  accepted_at timestamptz not null default now(),
  constraint teacher_payment_log_acceptances_version_key
    unique (studio_id, user_id, feature_key, terms_version)
);

create or replace function private.guard_teacher_payment_log_acceptance()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'TEACHER_PAYMENT_LOG_AUTH_REQUIRED'
      using errcode = '42501';
  end if;

  if not (select private.is_studio_staff(new.studio_id))
     or new.user_id is distinct from (select auth.uid()) then
    raise exception 'TEACHER_PAYMENT_LOG_ACCEPTANCE_ACCESS_DENIED'
      using errcode = '42501';
  end if;

  if new.feature_key <> 'teacher_payment_log'
     or new.terms_version <> 'draft-2026-12-18-v1' then
    raise exception 'TEACHER_PAYMENT_LOG_TERMS_VERSION_INVALID'
      using errcode = '23514';
  end if;

  -- The acceptance timestamp is set by the database, never trusted from the browser.
  new.accepted_at := now();
  return new;
end;
$function$;

revoke all on function private.guard_teacher_payment_log_acceptance() from public, anon, authenticated;

create trigger teacher_payment_log_acceptances_guard
  before insert on public.teacher_payment_log_acceptances
  for each row execute function private.guard_teacher_payment_log_acceptance();

create index teacher_payment_log_acceptances_user_idx
  on public.teacher_payment_log_acceptances (user_id, studio_id, accepted_at desc);

alter table public.teacher_payment_records enable row level security;
alter table public.teacher_payment_record_events enable row level security;
alter table public.teacher_payment_log_acceptances enable row level security;

revoke all on public.teacher_payment_records from public, anon, authenticated;
revoke all on public.teacher_payment_record_events from public, anon, authenticated;
revoke all on public.teacher_payment_log_acceptances from public, anon, authenticated;

grant select, insert, update on public.teacher_payment_records to authenticated;
grant select, insert on public.teacher_payment_log_acceptances to authenticated;
grant select on public.teacher_payment_records to service_role;
grant select on public.teacher_payment_record_events to service_role;
grant select on public.teacher_payment_log_acceptances to service_role;

create policy teacher_payment_records_select_staff
  on public.teacher_payment_records
  for select to authenticated
  using ((select private.is_studio_staff(studio_id)));

create policy teacher_payment_records_insert_staff
  on public.teacher_payment_records
  for insert to authenticated
  with check (
    (select private.is_studio_staff(studio_id))
    and recorded_by = (select auth.uid())
    and updated_by = (select auth.uid())
  );

create policy teacher_payment_records_update_staff
  on public.teacher_payment_records
  for update to authenticated
  using ((select private.is_studio_staff(studio_id)))
  with check (
    (select private.is_studio_staff(studio_id))
    and updated_by = (select auth.uid())
  );

create policy teacher_payment_log_acceptances_select_own
  on public.teacher_payment_log_acceptances
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and (select private.is_studio_staff(studio_id))
  );

create policy teacher_payment_log_acceptances_insert_own
  on public.teacher_payment_log_acceptances
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.is_studio_staff(studio_id))
  );

comment on table public.teacher_payment_records is
  'Teacher-entered payment notes for a studio. Amounts are not verified by Melody Voice or a payment provider.';
comment on table public.teacher_payment_record_events is
  'Append-only audit events for teacher-entered payment records. Client roles have no direct access.';
comment on table public.teacher_payment_log_acceptances is
  'Versioned acknowledgement that an authenticated teacher accepted the Teacher Payment Log terms.';
