# Automated encrypted Classroom database backups

The backup runner is independent of Netlify and GitHub Actions. It is
designed for a trusted Windows/macOS/Linux host (Windows can use WSL)
with Node 22+, Supabase CLI v3 (tested flags for v3.7), Docker and GnuPG.
The GitHub repository stays public; **never** place exported SQL, backup
files, credentials or private keys there. Do not put a live key into chat.

## 1. Prepare private storage and keys

Choose a protected local folder or a private synced drive folder outside
all Git repositories. Keep at least one additional protected/off-site copy.
Only ciphertext and a metadata manifest go into the backup destination.
Do not sync the secret decryption key with the backups.

On a secure recovery device, use `gpg --full-generate-key` to create a
dedicated encryption-capable key (use a strong passphrase; ensure the
key has an encryption subkey). Record and independently verify its full
fingerprint with `gpg --fingerprint`. Export **only the public key**
with `gpg --armor --export FULL_FINGERPRINT > backup-public.asc`.
Import that public key on the backup runner using
`gpg --import backup-public.asc`. Store the secret key and its passphrase
separately and securely, with a tested offline recovery copy. Losing the
private key makes the encrypted backups unrecoverable. The backup runner
does not require the private key.

## 2. Set up read-only export access

Use a trusted local terminal. Install the official tools and follow
[Supabase CLI installation and authentication](https://supabase.com/docs/guides/local-development/cli/getting-started).
Start Docker. Run `supabase login` and initialize/link the local checkout
to the Classroom project if required by the installed CLI. Do not store
credentials in Git or the backup folder. CLI v3 can target the project by
its exact reference. Where needed, provide SUPABASE_DB_PASSWORD using
the operating system's protected credential store, not a script or
command-line argument. The CLI may use its own stored account token for
temporary database access. Use a dedicated minimally scoped account where
available, with restricted machine access.

This script always uses the explicit Classroom project ref, not whatever
project happens to be linked. Follow Supabase's official dump procedure:
https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
The five SQL dump streams (roles, schema, records, migration history
schema and records) are encrypted with the public key as they are read.
No plaintext SQL files are written by the runner. Database tools run with
the credential available on the host; never enable debug logging.

## 3. Run manually first

From a trusted checkout on classroom-dev, use a private real directory
and verified full public-key fingerprint:

```sh
node scripts/encrypted-backup.mjs create "/private/backup-folder" "FULL_FINGERPRINT"
```

The script publishes a dated folder only after every export, encryption,
and checksum succeeds. It does not delete previous backups. Test a restore
from the first backup before counting it as reliable.

```sh
node scripts/encrypted-backup.mjs verify "/private/backup-folder/melody-voice-db-..." 7
```

On the offline recovery machine with the secret key available, unlock the
key in GnuPG's agent, then validate decryptability without saving SQL:

```sh
node scripts/encrypted-backup.mjs decrypt-check "/private/backup-folder/melody-voice-db-..." 7
```

A successful checksum/decryption check is not a successful database restore.

## 4. Automate only after the first run succeeds

Use Windows Task Scheduler (with a local Node/GnuPG/Supabase CLI installation
or WSL), macOS launchd, or cron/systemd on a trusted always-on host. Schedule
daily at 03:00 Europe/Oslo (or choose a time when your computer is usually
awake and Docker is running). Run under the same dedicated user whose
credential store and public key are configured. Set the working directory to
the trusted checkout, program to the absolute Node executable, and arguments
to the absolute script path, create, the private destination, and verified
public fingerprint. Do not include secrets in arguments or logs. Configure
the scheduler to retry failures and run missed jobs after startup if
supported. Disable parallel instances. Review nonzero exit statuses.
A sleeping/offline machine cannot perform backups; for unconditional daily
runs use a separately provisioned always-on host with private storage.
If using a synced folder, confirm sync success separately.

No scheduler is installed remotely by this code, and no GitHub Actions
workflow runs the live export. Test the schedule twice before relying on it.
Keep at least four weekly copies where feasible; define retention after
validating recovery. The runner intentionally never auto-deletes old backups.

## 5. Coverage limitations and recovery drill

The SQL files cover database records, roles, schema and migration history,
not the contents of Supabase Storage buckets (PDF/audio/video), Edge
Function environment secrets, project Auth/OAuth settings, or other
external configurations. Maintain a separate encrypted copy of actual
Storage bytes and protected configuration/recovery information. Five
separate dumps are not a single transactional snapshot; avoid concurrent
schema migrations or heavy writes at export time. If continuous consistency
or guaranteed recovery points are required, use an appropriate managed
backup/PITR arrangement. For schema changes to auth/storage and extensions,
follow the Supabase restore guide and Git migrations. Monthly, restore
only to a separate isolated private project/database and validate RLS,
lessons, payments, accounts, and materials. Never restore over the live
Classroom database as a test.

The runner uses OpenPGP encryption and SHA-256 ciphertext integrity checks.
The manifest is not a digital signature, and the script does not prove that
a cloud service has received files. A compromised runner or storage account
is not made completely safe by this system.
