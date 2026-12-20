# Migration reconciliation — 2026-12-18

Scope: GitHub branch `classroom-dev` and Supabase project `ljnxozzpbbrtwhthjsdi` (`melody-voice-classroom-dev`, development environment only).

## Current ledger state

The two repository versions that were previously missing from the hosted migration ledger have now been reconciled:

- `20261209113200_create_student_lesson_notifications`
- `20261209140000_add_secure_teacher_message_identity_rpc`

The SQL was **not replayed**. Before recording either version as applied, the live database was checked for the objects and their effective security state.

For `20261209113200`, the live database has the expected `student_notifications` columns, RLS, both student-scoped policies, read-state guard, lesson-change trigger, supporting indexes, and Realtime publication membership. The private notification functions exist with the intended security boundaries.

For `20261209140000`, the original public RPC has since been hardened by the later recorded migration `20261217184859`. The current database has the private SECURITY DEFINER implementation with an empty search path and a public SECURITY INVOKER wrapper. The older public SECURITY DEFINER body was not restored.

Both history rows now contain the original repository SQL in their `statements` field and are tagged as history repairs after live-schema verification. The Supabase migration list now includes both versions. This resolves the former two-version gap without re-running DDL.

## Historical hash clarification

The 2026-12-15 audit manifest is a historical snapshot; it is not a current-file checksum manifest.

For `20261208120000_secure_rls_auto_enable_function.sql`:
- The hosted ledger's recorded SQL is the original `REVOKE EXECUTE` statement.
- `supabase/migration-audit/applied/20261208120000_secure_rls_auto_enable_function.sql` preserves that exact historical statement; its Git blob SHA is `53f2aa5e4aee1cff587df630655c32b6fb08d344`, matching the manifest's `appliedSha`.
- The active migration file has a different SHA (`0a49c8c650fa81c3ba7830481dafe69140d990f5`) because it intentionally adds a guarded bootstrap for clean local replay and restores the hosted default-privilege posture. It does not replace an existing hosted helper.

Therefore the old report's claim that no historical snapshot existed was incorrect. The applied historical content is preserved and the active file's divergence is an intentional portability adjustment, not an unexplained loss of the original SQL. The 2026-12-15 manifest remains unchanged as a dated historical record.

The earlier divergence in `20261208120248` also remains traceable to its archived applied snapshot. Do not overwrite historical snapshots to make current executable files appear identical.

## Safe operating rule

Do not replay the two repaired migrations against this database. Do not use `db reset`, `db push`, or `migration repair` to rewrite this history again without a new comparison. Future schema changes should be added as new timestamped migrations on `classroom-dev`; preserve the immutable historical snapshots.

No production database or GitHub `main` branch was changed.


## Reconciliation — 2026-12-20

Scope remains limited to GitHub `classroom-dev` and Supabase project `ljnxozzpbbrtwhthjsdi` (`melody-voice-classroom-dev`).

### Migration history alignment

The repository and hosted database both had 72 migration rows/files, but nine version prefixes differed. The active migration filenames have now been aligned to the hosted migration versions:

| Previous repository version | Hosted / canonical version |
| --- | --- |
| `20261219140000_fair_time_server_timestamp` | `20261219132844_fair_time_server_timestamp` |
| `20261219153000_fair_time_finalization` | `20261219133316_fair_time_finalization` |
| `20261219170000_minute_based_package_balances` | `20261219140157_minute_based_package_balances` |
| `20261219180000_handle_package_time_overrun` | `20261219140854_handle_package_time_overrun` |
| `20261219181000_fix_generated_package_validation` | `20261219140954_fix_generated_package_validation` |
| `20261219142000_enforce_package_total_ms_not_null` | `20261219141641_enforce_package_total_ms_not_null` |
| `20261219190000_package_makeup_and_teacher_bonus_rules` | `20261219170929_package_makeup_and_teacher_bonus_rules` |
| `20261220102000_add_missing_payment_scope_fk_indexes` | `20261220101938_add_missing_payment_scope_fk_indexes` |

The already-applied `20261219171038_publish_lesson_time_records_realtime` file was moved from the repository-root `migrations/` directory into `supabase/migrations/`, where Supabase CLI discovers active migrations.

The untracked local follow-up `20261219182000_enforce_package_total_ms_not_null_after_column_creation` was archived under `supabase/migration-archive/superseded/`. After restoring the original migration order, the canonical `20261219141641` migration runs after `minute_based_package_balances` introduces `total_ms`; a second enforcement migration is unnecessary. The hosted column was checked and is `bigint NOT NULL`.

The hosted SQL for `20261219133316` is preserved verbatim at `supabase/migration-audit/applied/20261219133316_fair_time_finalization.sql`. The current branch version is functionally equivalent; the differences are comments and formatting. The hosted function was checked directly and includes the guard `seen_count = 2 AND active_count = 0` before setting `finalized_at`.

An idempotent forward reconciliation migration, `20261220171356_fair_time_finalization_presence_guard`, was applied. It reasserts the current function definitions and grants, performs no data rewrite, and is recorded in the hosted ledger. The original logic was already present; this entry is retained as an explicit history marker rather than presented as a behavior change.

After this forward entry, the hosted ledger contains 73 migrations. The repository's active migration directory is being brought to the same 73 versions. No reset, blind `db push`, or destructive DDL was used.

### Realtime publication

The database publication `supabase_realtime` includes `lesson_time_records`, `lessons`, `lesson_packages`, and `lesson_package_ledger`. This verifies publication configuration only; an authenticated teacher/student live-session test is still required after the frontend deployment.

No production Supabase project or GitHub `main` branch was changed.
