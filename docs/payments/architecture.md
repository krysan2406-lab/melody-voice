# Melody Voice Classroom — Billing and Teacher Payment Log Architecture

**Status:** approved product direction; implementation is staged on `classroom-dev` only. No live payments and no Stripe credentials are configured by this document.
**Business model:** SaaS for independent teachers/studios. Melody Voice sells access to its teaching software; it is not a marketplace and does not collect or distribute students' lesson payments.

## 1. Commercial model and money boundaries

### A. Melody Voice subscription — platform revenue
- The paying customer is the teacher/studio owner.
- Melody Voice is the seller of its own software subscription.
- Stripe Billing + Stripe Checkout are the planned provider for recurring subscriptions.
- One Stripe Customer and one subscription belong to the appropriate studio/account relationship.
- Stripe-hosted Customer Portal may support payment-method updates, invoices and subscription cancellation/management.
- Only verified Stripe webhooks update authoritative subscription state and product entitlements in Supabase.
- Cards and compatible wallets are presented by Stripe where eligible; do not promise a wallet method on every device or browser.

### B. Student-to-teacher lesson payments — outside the payment rail
- The teacher independently agrees lesson prices and payment terms with their students/guardians.
- Students pay the teacher directly using the teacher's own channels (e.g. bank transfer, cash, Vipps or the teacher's own payment provider).
- Melody Voice does not initiate, receive, hold, route, split, settle, refund or verify those funds.
- No Stripe Connect account is required for the current product model.
- No platform commission is charged on lesson payments.
- The optional Teacher Payment Log is a record-keeping tool: it stores values the teacher manually enters. It is not a transaction feed, bank reconciliation, payment processor or accounting system.

These flows must remain technically and visually separate. Never describe a teacher-entered amount as a payment verified by Melody Voice.

## 2. Product navigation and terminology

Replace the former `Inntekter` / revenue analytics concept with **Teacher Payment Log / Облік оплат**. The existing revenue calculations infer figures from package price and lesson completion; those figures must not be presented as actual money received.

Preferred language:
- "Recorded payments" / "Registrerte betalinger" / "Внесені записи оплат"
- "Entered by teacher" / "Registrert av lærer" / "Внесено викладачем"
- "Recorded amount" / "Registrert beløp" / "Записана сума"

Avoid:
- "Verified income", "confirmed deposits", "actual revenue" or equivalent unless the platform later receives authoritative transaction data from a legitimate integrated payment provider.
- Creating an impression that the platform checks bank accounts, Vipps, cash or external processors.

## 3. Teacher Payment Log — functional scope

A teacher may create a record with:
- student profile (within the teacher's studio);
- positive amount and ISO currency;
- payment/receipt date entered by the teacher;
- payment method label (cash, bank transfer, Vipps, card/other or unspecified);
- optional short note;
- the initial release does not link records to lesson packages; package-linked records and transactional booking-status synchronization are a separately reviewed follow-up.

Records are displayed with filters by period, student, currency and method. Totals must be grouped by currency; do not add NOK to EUR or UAH into one total. The page must make clear that totals reflect only records entered in the system, not independently verified transactions.

Records should support correction with an audit trail. Prefer void/correction over silent destructive deletion. Audit events should capture actor, timestamp, operation and a minimal set of changed fields; avoid retaining unnecessary free-text or sensitive payment details in audit payloads.

Do not collect:
- card PAN/CVC, wallet tokens, full bank account numbers or online banking credentials;
- bank statements or payment screenshots as a default workflow;
- national identity numbers or other high-risk identifiers;
- details unnecessary for the teacher's simple internal reference.

### Package interaction
The current `lesson_packages.payment_status` is also used by lesson scheduling to decide whether a package is available for booking. It must not be removed or reinterpreted until that dependency is refactored and tested.

The intended end state is:
- lesson package balance and lesson-usage ledger govern lesson availability;
- teacher-entered payment log records remain a separate, optional financial note;
- in the initial release, payment records do not automatically change package payment status or booking eligibility; the UI must state this clearly;
- no payment log entry may be treated as platform confirmation of receipt.

## 4. Data model and authorization direction

Proposed table: `teacher_payment_records`
- `id` UUID primary key;
- `studio_id` tenant boundary;
- `student_profile_id` belonging to the same studio;
- no package foreign key in the initial release; add only after a separate transaction and scheduling design is approved;
- `amount` numeric positive value and `currency` ISO 4217;
- `received_on` date entered by the teacher;
- `payment_method` constrained to an explicit allow-list;
- optional bounded `note`;
- `recorded_by`, `created_at`, `updated_by`, `updated_at`;
- a void/correction mechanism rather than silent deletion.

Proposed audit table: `teacher_payment_record_events`
- append-only events written by a private trigger function;
- event ID, record ID, studio ID, actor ID, timestamp, operation and minimal before/after values;
- no direct browser insert/update/delete grants.

Security requirements:
- RLS enabled.
- Only authenticated studio staff/teacher roles can read or write their studio's records; student roles get no access to this financial log.
- New records must bind to a student in the same studio.
- Client cannot set another user's `recorded_by`, change `studio_id`, or erase audit history.
- No service-role or provider secrets in frontend code.
- Keep tenant isolation in database policies, not only client-side filtering.

This is a design contract, not a deployed schema. Create and test a new additive migration before enabling the UI.

## 5. Legal and privacy boundaries

The teacher is intended to decide why and what student-payment data is entered and is therefore expected to act as controller for that teacher's records. Melody Voice is intended to host/process those records on the teacher's documented instructions as processor, while remaining an independent controller for its own account, subscription, security and service-operation data. This role allocation must be validated against actual product decisions and contracts; labels in a contract alone do not determine GDPR roles.

Before enabling the log for real users:
1. Publish product Terms of Service with a clearly scoped Teacher Payment Log section.
2. Put a GDPR Article 28 Data Processing Agreement in place for teacher-controlled student data (see the scope checklist in `docs/legal/teacher-payment-log-dpa-scope.md`).
3. Update the Privacy Notice using `docs/legal/teacher-payment-log-privacy-notice-addendum-draft.md`; verify processing purposes, data categories, recipient/subprocessor list, transfer locations and retention periods.
4. Provide teacher-facing guidance about informing students and choosing a lawful basis.
5. Set retention/deletion rules, including backup and audit-history handling.
6. Obtain Norwegian legal/accounting review before presenting this feature as suitable for statutory bookkeeping.

Terms may explain that teacher-entered values are not independently verified and the teacher is responsible for their own entries, external collection/refunds, invoices, taxes and bookkeeping. Terms cannot waive Melody Voice's mandatory duties, data-security obligations or liability that cannot lawfully be excluded.

The Payment Log is an organisational aid, not a substitute for a legally compliant accounting or invoicing system. In Norway, businesses generally have bookkeeping obligations and formal sales-documentation rules.

## 6. Stripe subscription architecture (next payment implementation stage)

Planned server-side components:
- `create-teacher-subscription-checkout`: verifies authenticated studio ownership, published price key and any existing subscription state; creates a Stripe Checkout Session in subscription mode on the Melody Voice platform account.
- `create-teacher-customer-portal`: creates a portal session only for the authenticated studio's Stripe Customer.
- `stripe-platform-webhook`: verifies raw-body signature, records event idempotently, and synchronizes subscription/customer/price/status/period data.
- `teacher_subscriptions`: authoritative mirror of the current provider subscription state.
- `payment_webhook_events`: idempotency inbox for platform subscription webhook events; do not store full raw payloads unless necessary.

Checkout success redirect is UX only; it must not grant paid access by itself. Webhook events are authoritative. Handle duplicate and out-of-order events safely. Keep all Stripe secret keys and webhook signing secrets in Supabase Edge Function secrets.

No student Checkout, Connect onboarding, connected-account webhook or student-payment order flow is planned in the current scope.

## 7. Existing schema transition plan

Already deployed on Supabase Dev:
- `teacher_subscriptions` — retain and use for Melody Voice subscriptions.
- `payment_webhook_events` — retain but scope to platform subscription events.
- `teacher_payment_accounts`, `lesson_payment_orders`, `platform_fee_settings` — legacy Connect/student-payment foundation; currently empty in the inspected Dev database and not part of the target model.
- `lesson_packages.payment_source` and its guard — Connect-specific compatibility layer; review dependencies before replacing/removing it.

Do not drop the legacy tables or columns in the same step as the first journal rollout. First inspect all frontend, SQL, test, Edge Function and migration references; add a tested transition migration; verify backups and remote Dev state; then remove only objects proven unused. Production and `main` are out of scope.

## 8. Implementation sequence

1. Approve this business/data-flow architecture.
2. Implement the teacher-entered Payment Log schema, RLS, validation and audit trail on `classroom-dev`; add isolated replay regression tests.
3. Replace inferred revenue analytics with explicit recorded-entry summaries and clear disclaimers; state that package scheduling/payment status remains separate until an atomic integration is implemented.
4. Prepare legal Terms, DPA and Privacy Notice for Norwegian legal review; do not call drafts final legal advice.
5. Remove Connect-only schema in a separate reviewed migration after dependency and data checks.
6. Implement Stripe Billing subscription Checkout, Customer Portal and verified webhooks in test mode.
7. Test subscription creation, renewals, failures, cancellations, duplicate/out-of-order webhooks and entitlement enforcement.
8. Keep live mode and any production deployment behind separate approval.

## 9. Explicit non-goals

- No marketplace or teacher discovery service.
- No student-to-teacher checkout or Stripe Connect in the current business model.
- No platform commission from students' lesson payments.
- No bank/Vipps integration or automatic payment verification.
- No claims that the teacher log is statutory bookkeeping software.
- No live Stripe charges until test-mode implementation, legal review and release gates are complete.
- No changes to `main` or production.
