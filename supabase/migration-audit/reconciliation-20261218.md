# Supabase migration reconciliation — 2026-12-18

Scope: repository branch `classroom-dev` at `d0a82338367d7f4756c2382c1e74da3fd5c41b8e`, Supabase project `ljnxozzpbbrtwhthjsdi` (`melody-voice-classroom-dev`).

This is a read-only reconciliation record. No SQL migrations were applied, no migration ledger rows were inserted or repaired, and no live database objects were changed.

## Repository and migration ledger

- SQL migration files in `supabase/migrations/`: **57**.
- Applied versions returned by the Supabase migration ledger: **55**.
- Applied ledger versions without a matching repository migration file: **0**.
- Repository migration files not present in the applied ledger: **2**:
  - `20261209113200_create_student_lesson_notifications.sql`
  - `20261209140000_add_secure_teacher_message_identity_rpc.sql`

The two ledger gaps must not be blindly replayed: their corresponding objects are already present in the live schema. The schema state and migration ledger need a controlled reconciliation before any attempt to apply either file.

## Verification of the two ledger gaps

### `20261209113200_create_student_lesson_notifications.sql`

Read-only database inspection confirmed:

- `public.student_notifications` exists with the expected identity, studio, student, lesson, notification type, subject, old/new start time, created time, and read time columns.
- RLS is enabled.
- The expected student-scoped SELECT and UPDATE policies exist.
- `private.guard_student_notification_read_update()` exists as a SECURITY INVOKER trigger function and enforces immutable notification content plus one-way read state.
- `private.notify_student_of_lesson_change()` exists as a SECURITY DEFINER trigger function with an empty search path.
- The `lessons_notify_student_after_update` trigger exists and invokes the private notification function.
- `student_notifications` is included in the `supabase_realtime` publication.
- The primary key, student/created-time index, unread index, and lesson index exist.

This establishes that the notification feature's principal schema objects are present. It does not prove that the missing version row is recorded in Supabase's migration ledger.

### `20261209140000_add_secure_teacher_message_identity_rpc.sql`

The function exists in a hardened final form:

- `private.get_classroom_message_teacher_name(uuid, uuid)` is SECURITY DEFINER with an empty search path.
- `public.get_classroom_message_teacher_name(uuid, uuid)` is a SECURITY INVOKER wrapper that calls the private implementation.

The live form differs from the original migration's public SECURITY DEFINER function, consistent with the later hardening migration `20261217184859_harden_message_identity_and_private_outbox.sql`, which is present in the applied ledger. Do not restore the older public SECURITY DEFINER body.

## Audit manifest comparison

The existing `supabase/migration-audit/manifest.json` is dated **2026-12-15** and contains 47 records, ending at version `20261215163559`. Eight later ledger-applied versions therefore post-date the manifest:

- `20261216110829_track_student_material_reads`
- `20261217122450_archive_and_restore_students`
- `20261217143915_fair_time_verified_lesson_accounting`
- `20261217145847_classroom_onboarding_progress`
- `20261217172045_lesson_reminder_queue_and_preferences`
- `20261217172229_schedule_lesson_reminder_dispatch`
- `20261217182915_harden_teacher_registration_for_google_oauth`
- `20261217184859_harden_message_identity_and_private_outbox`

Comparing the current Git tree blob SHAs with the manifest's recorded `appliedSha` values:

- **45 of 47** manifest-recorded migration files currently match their `appliedSha`.
- For `20261208120248_add_student_profiles_and_private_invitations`, the current repository file differs, but the archived applied snapshot matches the recorded `appliedSha`.
- `20261208120000_secure_rls_auto_enable_function` differs from its recorded `appliedSha` and has no archived applied snapshot. This remains an unresolved historical content discrepancy; the current database migration list does not expose the original SQL bytes or an applied content hash.

The manifest is retained as a historical audit record rather than silently rewritten. A refreshed audit should be produced after the unresolved historical discrepancy and two ledger gaps have been reviewed.

## Live Supabase advisor observations

- All **26** inspected application tables had RLS enabled.
- The advisor returned three warnings: leaked-password protection is disabled, and overlapping permissive SELECT policies exist on `public.classroom_messages` and `public.studio_members`.
- Eight private-schema tables have RLS enabled with no client-facing policies; this is consistent with keeping those tables inaccessible to direct client roles and using restricted functions instead.

These warnings were not changed as part of this read-only reconciliation. Leaked-password protection and the overlapping policies should be reviewed separately before release.
