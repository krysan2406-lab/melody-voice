import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, mkdir, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkBackup } from '../scripts/verify-backup.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'mv-backup-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const backup = path.join(root, 'backup');
  const repository = path.join(root, 'repo');
  await mkdir(backup); await mkdir(repository);
  for (const name of ['roles.sql', 'schema.sql', 'data.sql']) await writeFile(path.join(backup, name), '-- synthetic fixture only\n');
  return { backup, repository };
}
test('records and verifies checksums for a fresh local backup', async t => {
  const { backup, repository } = await fixture(t);
  assert.equal((await checkBackup(backup, { record: true, repository })).files, 3);
  assert.equal((await checkBackup(backup, { repository })).recorded, false);
  await assert.rejects(checkBackup(backup, { record: true, repository }), /EEXIST/);
});
test('detects changed or missing data', async t => {
  const { backup, repository } = await fixture(t);
  await checkBackup(backup, { record: true, repository });
  await writeFile(path.join(backup, 'data.sql'), 'different data');
  await assert.rejects(checkBackup(backup, { repository }), /integrity/);
  await rm(path.join(backup, 'data.sql'));
  await assert.rejects(checkBackup(backup, { repository }), /ENOENT/);
});
test('rejects old backup and directory inside the repo', async t => {
  const { backup, repository } = await fixture(t);
  const old = new Date(Date.now() - 8 * 86400000);
  await utimes(path.join(backup, 'data.sql'), old, old);
  await assert.rejects(checkBackup(backup, { record: true, repository }), /stale/);
  await assert.rejects(checkBackup(repository, { record: true, repository }), /outside/);
});
