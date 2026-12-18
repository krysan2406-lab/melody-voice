# Supabase migration reconciliation — 2026-12-18

Initial scope: repository branch `classroom-dev` at `d0a82338367d7f4756c2382c1e74da3fd5c41b8e`, Supabase project `ljnxozzpbbrtwhthjsdi` (`melody-voice-classroom-dev`).

The section below preserves the initial read-only reconciliation state before the subsequent security fix. The update at the end records the later migration and verification.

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


## Update — security audit and applied fix (2026-12-18)

After the initial read-only review, a further RLS inspection identified an overly broad SELECT policy on `public.lesson_time_records`. The original policy only checked that a referenced lesson existed; it did not verify that the requesting account belonged to the lesson's studio or was the active student attached to that lesson.

The issue was fixed with the new migration:

- Repository file: `supabase/migrations/20261218101626_restrict_lesson_time_record_reads.sql`
- Applied Supabase migration version: `20261218101626`
- New policy: staff must be active owner/teacher members of the lesson's studio, or the requester must be the active student associated with the same lesson, studio, and student profile.
- The policy definition was read back from `pg_policies` after application and matched the intended predicate.

Updated reconciliation counts:

- Repository SQL migration files: **60**.
- Applied Supabase migration versions: **58**.
- The two previously identified ledger gaps remain unaltered; no blind replay or ledger repair was performed.
- The historical manifest still has 47 records and is intentionally retained as a dated audit artifact, not rewritten without a full hash reconciliation. It now predates eleven applied versions.

Additional live security checks after the fix:

- All **18** tables in the exposed `public` schema have RLS enabled.
- No `anon` role has direct SELECT privilege on those public tables.
- The `classroom-materials` Storage bucket is private; object policies are tied to material rows and their RLS visibility.
- The Realtime publication contains eight Classroom tables. Broadcast/presence access for lesson workspaces is checked by `private.can_access_lesson_workspace`, which restricts access to the scheduled lesson's teacher or active student.
- Public SECURITY DEFINER RPCs are restricted to `service_role` or trigger-only execution; their search paths are empty. Private SECURITY DEFINER helpers also use an empty search path and explicit grants.
- The two overlapping permissive SELECT policy warnings were subsequently resolved by migration `20261218102136_consolidate_overlapping_select_policies.sql`. Each pair was combined into one policy using the same OR predicates, preserving the previous access semantics. The performance advisor now returns no warnings. Leaked-password protection remains disabled and requires an Auth dashboard setting.

The security migration was applied only to the Supabase development project named above. No production project or GitHub `main` branch was modified.


The second migration applied during this audit was:

- Repository file: `supabase/migrations/20261218102136_consolidate_overlapping_select_policies.sql`
- Applied Supabase migration version: `20261218102136`
- Both SELECT policy pairs were consolidated using equivalent OR predicates; the advisor was re-run and returned no performance findings.


A final privacy hardening migration was also applied:

- Repository file: `supabase/migrations/20261218103354_remove_legacy_public_teacher_note.sql`
- Applied Supabase migration version: `20261218103354`
- The legacy `public.lessons.teacher_note` column was constrained to the empty string, had no non-empty values, and was not referenced by active Classroom client code or database functions/views.
- The column and its legacy constraint were removed from the Realtime-published `lessons` table, eliminating an unnecessary authenticated read surface. Future teacher-only notes must use a private table and a teacher-authorized RPC.
- The live schema was checked after application: the column no longer exists.


## Final reconciliation update — 2026-12-18

The two historical ledger gaps are now closed by recording the exact original SQL in the existing migration ledger after verifying the live objects. Neither SQL migration was executed a second time:

- `20261209113200_create_student_lesson_notifications`: verified table columns, RLS, two student-scoped policies, read-state guard function, lesson-change trigger, supporting indexes, and Realtime publication entry.
- `20261209140000_add_secure_teacher_message_identity_rpc`: verified the private SECURITY DEFINER implementation, empty search path, and public SECURITY INVOKER wrapper. The later hardening version `20261217184859` remains recorded and its result was preserved.

Both records were added with their original migration SQL in the `statements` field and an explicit repair provenance label. A fresh `list_migrations` read returned both versions.

### Correction to the historical hash finding

The earlier paragraph saying `20261208120000` had no archived applied snapshot was incorrect. The exact hosted SQL is retained at `supabase/migration-audit/applied/20261208120000_secure_rls_auto_enable_function.sql`; its blob SHA `53f2aa5e4aee1cff587df630655c32b6fb08d344` matches both the dated manifest's `appliedSha` and the statement currently stored in the hosted ledger.

The active migration file is intentionally different (blob SHA `0a49c8c650fa81c3ba7830481dafe69140d990f5`) because it contains the guarded clean-replay bootstrap and hosted default-privilege setup. The historical SQL and the current portable executable migration are both preserved. This is a documented intentional divergence, not an unresolved historical hash loss.

The 2026-12-15 manifest was not rewritten; it remains a dated snapshot. The current reconciliation state is documented in `supabase/MIGRATION-RECONCILIATION.md`.

This repair affected only Supabase development project `ljnxozzpbbrtwhthjsdi`; no production project or GitHub `main` branch was changed.
