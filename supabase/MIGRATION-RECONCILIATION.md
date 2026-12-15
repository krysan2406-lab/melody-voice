# Migration reconciliation (2026-12-15)

All 47 recorded development database migration versions are present in the active GitHub migration folder. 25 files match the applied SQL snapshot after normalization; 22 differ (formatting and some substantive changes). Exact recorded SQL for those 22 is preserved in migration-audit/applied, outside the executable migration folder. The manifest records both hashes. Existing active files are intentionally not overwritten because a disposable clean replay has not been validated. Prior historical aliases remain in migration-archive.

Two repository-only migration versions remain:
- 20261209113200_create_student_lesson_notifications.sql: live policies, triggers, indexes, publication and both function bodies inspected; functions match normalized bodies.
- 20261209140000_add_secure_teacher_message_identity_rpc.sql: live function body matches normalized repository body.

Do not re-run these files against development, mark them applied manually, or run blanket db push. First replay on a disposable database, compare its schema with development, then use the official migration repair process only after verifying all objects and privileges. No live migration history was rewritten.

## Replay compatibility changes

20261208120000 now bootstraps the hosted RLS helper and event trigger if absent. Its original recorded SQL is preserved in migration-audit/applied. The December 15 manifest is a historical snapshot before this compatibility edit; it is not a claim that active migration bytes still match. The hosted database and its migration history have not been changed.
