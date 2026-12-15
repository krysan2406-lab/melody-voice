# Migration reconciliation

The active development database migration versions are the source for the newly imported migration files. Historical repository aliases were preserved in `supabase/migration-archive/` (not executed by the CLI). No live history was rewritten. The following repository-only versions are retained because the corresponding objects exist in the live schema but no matching migration version was recorded:

- 20261209113200_create_student_lesson_notifications.sql
- 20261209140000_add_secure_teacher_message_identity_rpc.sql

Do not run a blanket db push or migration repair until these two files have been compared with live definitions and a clean replay has been tested. Matching version files that already existed in GitHub have not been replaced; their contents also require comparison before claiming exact replay parity. Keep future SQL migration filenames aligned to the version actually recorded by Supabase. The new security migrations are 20261215163525 and 20261215163559.
