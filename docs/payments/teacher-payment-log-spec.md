# Teacher Payment Log — Product and Technical Specification

**Target:** `classroom-dev` only  
**Status:** implementation specification; not yet enabled for end users.

## Product promise

The Payment Log lets a teacher keep a convenient record of money they say they received from their own students. It does not process or verify the transaction. Melody Voice stores and displays the teacher's entries only.

The page should be named **Облік оплат / Betalingsoversikt / Журнал оплат**, not Revenue or Inntekter.

## Teacher workflow

1. Open the Payment Log.
2. Select an existing student from the teacher's own studio.
3. Enter amount, currency, payment date and method.
4. Add an optional short note. The first release does not associate records with lesson packages.
5. Save. The entry is labeled "Entered by teacher".
6. Correct an entry by editing it with an auditable change history, or void it with a reason. Do not silently erase financial history.

## List and summary

- Filters: date range, student, payment method and currency.
- Search by student display name.
- Totals are per currency; never sum across different currencies.
- Show number of entries and total entered amount, clearly captioned "Based on records entered by you".
- Void entries are visible in history but excluded from active totals.
- Do not show "unpaid balance" unless the teacher explicitly creates a separately defined receivable workflow; do not infer it from package records.
- Export CSV may be considered later, but it must export only the teacher's own studio rows and label them as teacher-entered records.

## Initial field contract

| Field | Required | Rules |
|---|---|---|
| Student | Yes | Existing student profile in current studio |
| Amount | Yes | Positive decimal; currency-aware formatting |
| Currency | Yes | ISO 4217; default may follow studio setting but must be editable |
| Received date | Yes | Date selected by teacher; no claim of independent verification |
| Payment method | Yes | Cash, bank transfer, Vipps, card/other, unspecified |

| Note | No | Short, max 500 chars; warn users not to enter bank/card credentials or sensitive IDs |

## Terminology and UI disclaimers

Use:
- "Recorded by you" / "Registrert av deg" / "Внесено вами".
- "Recorded amount" / "Registrert beløp" / "Записана сума".
- "This is not a verified bank transaction" / "Dette er ikke en bekreftet banktransaksjon" / "Це не підтверджена банківська транзакція".

Do not use "verified payment", "confirmed deposit", "actual revenue" or similar.

## Data protection and tenant security

- Only studio staff/teachers can read and manage the studio's records.
- Students cannot read the teacher's Payment Log.
- RLS and database constraints enforce studio/student tenant relationships.
- Write `recorded_by` and audit actor on the server/database from the authenticated identity; do not trust client-supplied actor IDs.
- No hard delete in the initial release; use a void action and an audit trail.
- Audit logs must be append-only and not directly writable by clients.
- No card details, bank credentials, full account numbers or payment screenshots.
- Establish retention and erasure rules before public launch.

## Relationship to lesson packages

Today, `lesson_packages.payment_status` is used as a booking prerequisite and not only as a display label. Preserve it until a separate migration replaces the dependency.

The initial Payment Log is deliberately separate from lesson-package scheduling and its current payment flag. This is a known limitation, not an automatic reconciliation workflow:
- A payment entry is a teacher-entered financial record.
- A package status is a teacher-managed operational flag used by scheduling.
- The first implementation must explicitly decide whether a package-linked entry synchronizes the package flag, and if so, perform that in one database transaction with an audit event.
- Do not implement a two-request browser sequence that can save the payment but fail to update the package (or vice versa).
- Partial payments are not represented by the current package status model; do not automatically mark a package as paid from a partial amount.

## Acceptance tests

1. Teacher A cannot read or mutate Teacher B's records.
2. Student role cannot read or write Payment Log records.
3. A student belonging to another studio is rejected at database level.
4. Client cannot set another `recorded_by`, change studio ownership or write audit rows.
5. Amount must be positive; currency and method must be valid; note is length-bounded.
6. Void/correction is auditable; void records are excluded from totals.
7. Mixed currencies are never combined into one sum.
8. UI clearly identifies every amount as teacher-entered and not provider-verified.
9. Existing lesson creation, package reservation, completion, cancellation and remaining-balance logic continue to pass.
10. No Stripe Connect UI, student Checkout or student-payment webhook is introduced.
