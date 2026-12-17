# Classroom security and backup operations

## Security CI

The Classroom security workflow runs on pushes and pull requests for
`classroom-dev` only. Gitleaks checks branch history and the working tree
for leaked credentials with redacted output; CodeQL analyzes JS/TS using
security-extended queries; Node runs security and backup-check regression
tests. Inspect Actions and Security / Code scanning after each run. A
reported secret must be investigated and, if real, revoked/rotated;
removing a file alone does not invalidate an exposed credential. No
production credentials or database data are required by the workflow.
CodeQL results are reported to GitHub; a successful scan is not a guarantee
that no findings exist. Branch protection is not configured by this change.

## Database backups

The current Free Supabase project does not have automatic daily backups.
Do not put backups or credentials in GitHub, public Actions artifacts,
Netlify, or the application. Use an encrypted local or private external
volume with restricted access and a second encrypted off-site copy.

At least weekly (daily when lessons/payments become active):
1. Use the official [Supabase backup procedure](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
   to export roles, schema and data into a NEW private directory outside
   every repository. Confirm the connection is for the Classroom project.
   Use a trusted local terminal, never a CI log or chat, for credentials.
   Follow the guide for auth/storage schema changes and migration history.
   Keep the database export filenames roles.sql, schema.sql, data.sql.
   Check that each CLI export succeeds before recording the manifest.
2. Run from the repository (Node 22 or later):

   ```sh
   node scripts/verify-backup.mjs record "/path/to/private/backup"
   node scripts/verify-backup.mjs verify "/path/to/private/backup" 7
   ```

   The record command refuses to overwrite an existing manifest. Verify
   checks SHA-256 hashes, non-empty files and age, without printing row data.
   The manifest is local and is not a signature or proof of a complete
   backup. Copy it with the backup to the protected second location.
3. Maintain separate protected copies of the Storage objects (PDFs,
   audio, etc.), configuration and secret recovery information. Database
   dumps do not contain Storage file bytes. Never export encryption keys,
   tokens or passwords to the repository. See
   [Supabase backup coverage](https://supabase.com/docs/guides/platform/backups).
4. At least monthly, and before high-risk changes, test recovery into a
   separate disposable/private environment, following the official guide.
   Validate migrations, RLS, teachers/students, lessons, payments, messages
   and sample Storage downloads. Do not restore into the active project.
   Record only the date, status and any failures, not personal data.
5. Review the latest successful backup date and restore test regularly.
   A missing, stale or mismatched backup is a failure. File checksum checks
   alone do NOT prove recoverability. Keep at least four weekly copies
   where feasible; retention and storage costs must be controlled by the
   operator.

GitHub scheduled workflows use the default branch. This branch-only
change intentionally does not install a scheduled workflow in main.
