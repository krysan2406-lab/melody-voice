# Migration reconciliation (2026-12-15)

All 47 recorded hosted development migration versions are present in the executable migration folder. The two repository-only migrations remain in chronological order; their live functions and related objects were previously inspected. No live history has been rewritten.

The original 2026-12-15 audit found 22 same-version file differences. The clean replay exposed a real historical dependency: the early student-profile migration had already removed teacher_notes, whereas the next migration explicitly drops it. To preserve chronological dependencies, all 22 differing executable files have now been restored from the normalized SQL recorded in the hosted database. Earlier edited copies remain in migration-archive/pre-replay, and recorded SQL remains in migration-audit/applied. The audit manifest is a historical snapshot, not the current executable file manifest.

## Intentional portability exception

20261208120000 now creates the hosted RLS helper and trigger on fresh databases where absent, then revokes API execution. The original recorded SQL remains in migration-audit/applied. No platform helper is replaced on a database where it already exists.

## Release gate

The isolated CI workflow starts a disposable Supabase instance, resets it locally without seeds, and runs rollback-only schema and RLS/lesson lifecycle checks. Never use --linked or a hosted database URL for this workflow. A successful replay is necessary but does not by itself prove full schema equivalence or reconcile the two unrecorded versions. Do not run db push or migration repair against development until schema and history reconciliation has been separately verified.

The bootstrap additionally mirrors the hosted postgres role's public-schema default API privileges (no implicit CRUD, sequence or named-role function grants). The student invitation migration explicitly enables RLS on private.studio_invitations, matching the live catalog. Both original recorded statements remain in migration-audit/applied. These are replay portability corrections, not changes to the hosted database.
