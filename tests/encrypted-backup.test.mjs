import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBackup, verifyBackup, PROJECT } from '../scripts/encrypted-backup.mjs';

test('actual OpenPGP encrypt/decrypt, integrity, freshness and fail-closed publication', { timeout: 60000 }, async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'melody-encrypted-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const repo = path.join(temp, 'repo'), destination = path.join(temp, 'private'), home = path.join(temp, 'gpg');
  await mkdir(repo); await mkdir(destination); await mkdir(home, { mode: 0o700 });
  const args = ['--no-options', '--homedir', home, '--batch', '--pinentry-mode', 'loopback', '--passphrase', ''];
  execFileSync('gpg', [...args, '--quick-generate-key', 'Disposable backup test <backup-test@example.invalid>', 'rsa2048', 'encr', '1d'], { stdio: 'ignore' });
  const key = execFileSync('gpg', ['--homedir', home, '--with-colons', '--fingerprint', '--list-keys'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split('\n').find(line => line.startsWith('fpr:')).split(':')[9];
  const cli = path.join(temp, 'fixture-cli');
  await writeFile(cli, '#!/usr/bin/env node\n' + `
const args = process.argv.slice(2);
if (!args.includes('--remote=${PROJECT}')) process.exit(9);
if (args.includes('--role-only')) console.log('SET statement_timeout = 0; -- SYNTHETIC ONLY');
else if (args.includes('--data-only')) console.log('COPY ' + (args.includes('supabase_migrations') ? 'supabase_migrations' : 'public') + '.fixture FROM stdin;\\nSYNTHETIC ONLY\\n\\\\.');
else console.log('CREATE TABLE public.fixture (id int); -- SYNTHETIC ONLY');
`, { mode: 0o700 });
  const options = { repository: repo, recipient: key, supabase: cli, gpgHome: home };
  const published = await createBackup(destination, options);
  assert.equal((await readdir(destination)).length, 1);
  assert.equal((await verifyBackup(published, { repository: repo })).files, 5);
  assert.equal((await verifyBackup(published, { repository: repo, decrypt: true, gpgHome: home })).decrypted, true);
  const encrypted = await readFile(path.join(published, 'data.sql.gpg'));
  assert.equal(encrypted.includes(Buffer.from('SYNTHETIC ONLY')), false);
  await assert.rejects(verifyBackup(published, { repository: repo, now: Date.now() + 8 * 86400000 }), /stale/);
  await assert.rejects(createBackup(repo, options), /outside/);
  const other = path.join(temp, 'other'); await mkdir(other); await mkdir(path.join(other, '.git'));
  await assert.rejects(createBackup(other, options), /inside a Git/);
  await writeFile(cli, '#!/usr/bin/env node\nconsole.log("partial data"); process.exit(1);\n', { mode: 0o700 });
  await assert.rejects(createBackup(destination, options), /failed|EPIPE/);
  assert.equal((await readdir(destination)).length, 1);
  await writeFile(path.join(published, 'data.sql.gpg'), Buffer.concat([encrypted, Buffer.from('tamper')]));
  await assert.rejects(verifyBackup(published, { repository: repo }), /checksum/);
});
