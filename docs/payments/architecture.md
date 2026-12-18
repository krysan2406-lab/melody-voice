# Melody Voice Classroom — Payment Architecture

Status: architecture preparation only (no live payments, no Stripe credentials, no database changes).
Target branch: `classroom-dev` only.
Decision: platform commission on student-to-teacher payments is **0% at launch**, but the design must support a configurable future fee.

## 1. Business model and money flows

### A. Teacher subscription (platform revenue)
- Customer: teacher / studio owner.
- Merchant of record / Stripe account: Melody Voice platform Stripe account.
- Product: recurring Classroom subscription (plans and prices must be confirmed before production).
- Payment methods: cards, Apple Pay and Google Pay when Stripe Checkout makes them available on the customer's device/browser.
- Stripe Billing owns subscription lifecycle; verified webhooks synchronize entitlement state into Supabase.

### B. Student package payment (teacher revenue)
- Customer: student (or parent/guardian, where applicable).
- Seller / connected account: the teacher's eligible Stripe Connect account.
- Recommended initial model: Connect **direct charges** on the connected account, subject to confirmation of the chosen Connect account type and Stripe's current country/product requirements.
- Application fee: 0 at launch. Keep a server-controlled configurable fee in basis points for a possible later platform commission.
- Payment methods: cards, Apple Pay and Google Pay where eligible and available.
- Teacher onboarding and verification must be completed before accepting online payments.

These are separate payment domains. Student package proceeds must never be mixed with platform subscription revenue.

## 2. Existing Classroom integration points

The current database already contains:
- `studios` and `studio_members` for teacher/studio ownership and roles.
- `student_profiles` for the student identity within a studio.
- `lesson_packages` with amount, currency, payment status and purchased timestamp.
- `lesson_package_ledger` as append-only lesson usage/refund accounting.

The existing package UI supports manual payment registration. Preserve that workflow for cash/bank transfer, but distinguish it from Stripe-confirmed online payments. A browser action must not be able to mark an online order as paid.

The teacher subscription page is currently a demo; plan selection is stored locally and no real subscription is created.

No payment-specific tables or Stripe Edge Functions were found in the current public schema/function inventory at the time of this review.

## 3. Proposed data model (logical design; not yet migrated)

### `teacher_payment_accounts`
- `id` UUID primary key
- `studio_id` FK to studios, unique where one payout account per studio is intended
- `stripe_account_id` unique, server-written
- `onboarding_status` enum-like text: pending / in_progress / enabled / restricted
- `charges_enabled`, `payouts_enabled`, `details_submitted`
- `country`, `currency`, timestamps
- Never store bank account or card details in this table.

### `teacher_subscriptions`
- `id`, `studio_id`, `stripe_customer_id`, `stripe_subscription_id`
- `plan_key`, `status`, `current_period_start`, `current_period_end`
- `cancel_at_period_end`, timestamps
- State is synchronized only from verified Stripe events / trusted server operations.

### `lesson_payment_orders`
- `id`, `studio_id`, `student_profile_id`, `lesson_package_id`
- `teacher_payment_account_id`
- `amount_minor` (integer minor currency units), `currency`
- `status`: pending / processing / paid / failed / cancelled / refunded / partially_refunded
- `provider` (stripe), `stripe_payment_intent_id`, `stripe_checkout_session_id`
- `application_fee_minor` (0 at launch), idempotency key, timestamps
- Snapshot seller, package description and amount at checkout creation; do not trust a client-submitted amount.

### `payment_webhook_events`
- Unique Stripe event ID, event type, connected-account context, processing status, processed timestamp and safe error metadata.
- Used for webhook idempotency and replay-safe processing.
- Do not store full sensitive payloads unless strictly required; redact personal/payment data.

### `platform_fee_settings`
- Server-controlled configuration, e.g. `student_payment_fee_bps` = 0.
- Only trusted administrators/service role can change it.
- Calculate any future fee server-side and persist the exact fee snapshot on each order.
- Never let a browser set or override the fee.

A separate provider-neutral transaction ledger may be added if refund/reconciliation requirements justify it; do not duplicate the existing lesson usage ledger.

## 4. Trusted payment flows

### Student package
1. Authenticated student/guardian starts checkout for a package belonging to the correct studio.
2. Edge Function validates the user, studio membership, package availability, teacher Connect account readiness, currency and server-stored package price.
3. Function creates a pending order and a Stripe Checkout Session / PaymentIntent on the connected account using an idempotency key.
4. Stripe handles card / Apple Pay / Google Pay presentation.
5. Stripe sends a signed webhook. The function verifies the signature against the raw request body and correct endpoint secret/account context.
6. Event is recorded idempotently. Only a successful, correctly scoped payment event transitions the order to paid and updates the related package payment fields.
7. Lesson balance continues to be derived from the existing lesson package ledger; payment does not create lesson usage entries.

### Teacher subscription
1. Teacher chooses a published plan.
2. Edge Function validates studio ownership and creates/updates a Stripe Billing subscription on the platform account.
3. Stripe Billing webhooks are signature-verified and idempotently synchronize subscription status and entitlements.
4. Access is based on trusted subscription state, not the checkout success redirect.

### Manual/offline package payment
- Keep the existing teacher workflow, clearly labeled as manual/offline registration.
- Record who registered it and when (audit trail should be added if not already present).
- Manual registration must not impersonate a Stripe payment or create a Stripe transaction ID.

## 5. Edge Functions (proposed boundaries)

- `create-teacher-connect-account`: create or retrieve the connected account for an authorized studio owner.
- `create-teacher-connect-onboarding-link`: issue short-lived onboarding links after authorization.
- `create-student-package-checkout`: validate package and create connected-account checkout.
- `create-teacher-subscription-checkout`: create platform subscription checkout.
- `stripe-platform-webhook`: verify and process platform subscription events.
- `stripe-connect-webhook`: verify and process connected-account payment/account events.

Use separate webhook endpoints/secrets for platform and Connect event contexts where required by Stripe's configuration. Keep Stripe secret keys and webhook secrets only in Supabase Edge Function secrets. Never expose service-role keys or Stripe secrets in frontend code.

## 6. Security and correctness requirements

- RLS enabled on every exposed payment table; students see only their own orders, teachers see only their studio's orders, and sensitive provider identifiers are not broadly exposed.
- No client INSERT/UPDATE permissions for authoritative payment state, Stripe IDs, application fees, or subscription status.
- All amount/currency/teacher/account/package relationships validated server-side.
- Verify webhook signatures against raw body; reject invalid signatures.
- Unique event IDs and idempotency keys; processing must be safe under duplicate and out-of-order delivery.
- Do not grant broad SECURITY DEFINER functions as a shortcut. Keep privileged operations inside narrowly scoped Edge Functions or carefully reviewed private-schema functions.
- Refunds must be processed through Stripe and reconciled via webhook; lesson credit/refund policy must be explicitly defined before implementation.
- Never store card numbers, CVC, wallet tokens, or bank account credentials in Supabase.
- Log correlation IDs and safe operational metadata, not secrets or full payment data.
- Add rate limits / abuse controls to checkout creation and onboarding-link creation.

## 7. Wallets and user experience

Use Stripe Checkout first to reduce custom payment UI and wallet integration complexity. Apple Pay and Google Pay are dynamically shown only where device, browser, wallet setup, domain and Stripe eligibility permit; keep card payment as fallback. Verify the production domain with Stripe where required. Do not promise that every customer will see both wallet buttons.

## 8. Norway and launch prerequisites

Before enabling live charges:
- Confirm Stripe Connect availability and account configuration for the platform and each teacher's legal/business status in Norway (including sole proprietors where eligible).
- Confirm who is the seller to the student, receipt/invoice obligations, VAT/tax treatment, refund/chargeback responsibility and consumer terms with a Norwegian accountant/legal adviser.
- Confirm Stripe's current Connect charge-type, wallet, recurring billing and country requirements against official documentation.
- Set production prices and currencies (NOK recommended for the initial Norway market unless product requirements say otherwise).
- Complete test-mode onboarding and end-to-end tests before live mode.

## 9. Implementation sequence

1. Freeze and review the schema/RLS contract for the existing package and studio model.
2. Confirm Stripe platform account and Connect account type/charge model.
3. Add migrations for payment accounts, orders, subscriptions, webhook event inbox and fee configuration.
4. Add Edge Functions and secrets in test mode.
5. Add teacher onboarding UI and student checkout UI; preserve manual/offline registration.
6. Add webhook-driven status synchronization and audit trail.
7. Test success, failure, cancellation, duplicate/out-of-order webhooks, refunds, restricted Connect accounts, insufficient permissions, and wallet/card fallbacks.
8. Run Supabase security advisors and repository CI; only then consider live mode.

## 10. Explicit non-goals at this stage

- No live Stripe activation.
- No real card/wallet data handling.
- No database migration or schema mutation as part of this architecture document.
- No changes to the `main` branch.
- No assumption that Vipps is supported for the chosen Connect flow; evaluate it separately.
