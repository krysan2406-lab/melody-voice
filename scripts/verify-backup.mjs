// Local-only backup integrity/freshness checker. Never upload SQL dumps.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { realpath, stat, readFile, writeFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const names = ['roles.sql', 'schema.sql', 'data.sql'];
const manifestName = 'backup-manifest.json';
const project = 'ljnxozzpbbrtwhthjsdi';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function inspect(directory) {
  const entries = {};
  for (const name of names) {
    const file = path.join(directory, name);
    const info = await lstat(file);
    if (!info.isFile() || info.size === 0) throw Error(name + ': missing regular nonempty file');
    entries[name] = { bytes: info.size, sha256: await digest(file), modifiedAt: info.mtime.toISOString() };
  }
  return entries;
}
export async function checkBackup(directory, { record = false, now = Date.now(), maxAgeDays = 7, repository = repo } = {}) {
  const root = await realpath(directory);
  const relative = path.relative(await realpath(repository), root);
  if (relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)))
    throw Error('Use a private backup directory outside the repository.');
  if (!(await stat(root)).isDirectory()) throw Error('Backup path must be a directory.');
  if (!Number.isFinite(maxAgeDays) || maxAgeDays <= 0) throw Error('Invalid backup age limit.');
  const files = await inspect(root);
  for (const name of names) {
    const age = now - Date.parse(files[name].modifiedAt);
    if (age > maxAgeDays * 86400000 || age < -300000) throw Error(name + ': stale or invalid modification time');
  }
  const manifestPath = path.join(root, manifestName);
  if (record) {
    await writeFile(manifestPath, JSON.stringify({ version: 1, project, recordedAt: new Date(now).toISOString(), files }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    return { recorded: true, files: names.length };
  }
  if (!(await lstat(manifestPath)).isFile()) throw Error('Invalid manifest file.');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest.version !== 1 || manifest.project !== project) throw Error('Incorrect backup manifest version/project.');
  const recorded = Date.parse(manifest.recordedAt);
  if (!Number.isFinite(recorded) || now - recorded > maxAgeDays * 86400000 || recorded - now > 300000)
    throw Error('Backup manifest is stale or invalid.');
  for (const name of names) {
    const expected = manifest.files?.[name];
    if (!expected || expected.bytes !== files[name].bytes || expected.sha256 !== files[name].sha256)
      throw Error(name + ': integrity verification failed.');
  }
  return { recorded: false, files: names.length };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, directory, days = '7'] = process.argv.slice(2);
  try {
    if (!['record', 'verify'].includes(mode) || !directory)
      throw Error('Usage: node scripts/verify-backup.mjs record|verify PRIVATE_DIRECTORY [max-age-days]');
    const result = await checkBackup(directory, { record: mode === 'record', maxAgeDays: Number(days) });
    console.log(result.recorded ? 'Recorded checksums for three local backup files.' : 'PASS: three backup files match their manifest and freshness limit.');
    console.log('This checks file integrity and freshness only, not completeness or restorability.');
  } catch (error) {
    console.error('Backup check failed:', error.code ? error.code : error.message);
    process.exitCode = 1;
  }
}
