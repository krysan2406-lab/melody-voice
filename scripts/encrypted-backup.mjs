// Melody Voice: private, streaming OpenPGP database backups.
// No database credentials, plaintext SQL, or private keys are written by this script.
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const PROJECT = 'ljnxozzpbbrtwhthjsdi';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DUMPS = [
  ['roles.sql.gpg', ['--role-only'], /(?:CREATE|ALTER|GRANT|SET)\s/i],
  ['schema.sql.gpg', [], /CREATE\s+TABLE\s/i],
  ['data.sql.gpg', ['--data-only', '--use-copy', '-x', 'storage.buckets_vectors', '-x', 'storage.vector_indexes'], /COPY\s+(?:"public"|public)\./i],
  ['history_schema.sql.gpg', ['--schema', 'supabase_migrations'], /CREATE\s+TABLE\s/i],
  ['history_data.sql.gpg', ['--data-only', '--use-copy', '--schema', 'supabase_migrations'], /COPY\s+(?:"supabase_migrations"|supabase_migrations)\./i],
];
const MANIFEST = 'encrypted-backup-manifest.json';
const TIMEOUT = 30 * 60 * 1000;

function inside(dir, parent) {
  const relative = path.relative(parent, dir);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}
async function privateDirectory(dir, repository) {
  const root = await realpath(dir);
  if (!(await lstat(root)).isDirectory()) throw Error('Backup location must be a directory.');
  if (inside(root, await realpath(repository))) throw Error('Backup location must be outside the Git repository.');
  // Refuse any nested Git checkout, even an unrelated/public repo.
  for (let current = root;; current = path.dirname(current)) {
    try { await lstat(path.join(current, '.git')); throw Error('Backup location is inside a Git repository.'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (current === path.dirname(current)) break;
  }
  return root;
}
function fingerprint(value) {
  const f = String(value || '').toUpperCase();
  if (!/^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(f)) throw Error('Supply the verified full OpenPGP public-key fingerprint.');
  return f;
}
function child(tool, args, options = {}) {
  return spawn(tool, args, { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], ...options });
}
function completion(process, label) {
  return new Promise((resolve, reject) => {
    process.once('error', () => reject(Error(label + ' could not start.')));
    process.once('close', code => code === 0 ? resolve() : reject(Error(label + ' failed (exit ' + String(code) + ').')));
  });
}
function sanitizedGpgEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:SUPABASE_|PGPASSWORD$|PGPASSFILE$|DATABASE_URL$)/i.test(key)));
}
export async function encryptStream(source, output, recipient, { gpg = 'gpg', gpgHome } = {}) {
  const f = fingerprint(recipient);
  const args = ['--no-options', ...(gpgHome ? ['--homedir', gpgHome] : []), '--batch', '--no-tty',
    '--trust-model', 'always', '--recipient', f, '--encrypt', '--output', '-'];
  const p = child(gpg, args, { env: sanitizedGpgEnv() });
  const timeout = setTimeout(() => p.kill(), TIMEOUT);
  try {
    await Promise.all([
      completion(p, 'Encryption'),
      pipeline(source, p.stdin),
      pipeline(p.stdout, createWriteStream(output, { flags: 'wx', mode: 0o600 }))
    ]);
  } catch (error) { p.kill(); throw error; }
  finally { clearTimeout(timeout); }
}
async function dumpEncrypted(directory, filename, flags, marker, options) {
  // Explicit project ref prevents accidentally exporting the wrong linked project.
  const p = child(options.supabase || 'supabase', ['db', 'dump', '--remote=' + PROJECT, ...flags],
    { cwd: options.repository, env: process.env });
  p.stdin.end();
  let bytes = 0, matched = false, tail = '';
  const inspect = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      const sample = tail + chunk.toString('utf8');
      if (marker.test(sample)) matched = true;
      tail = sample.slice(-512);
      callback(null, chunk);
    }
  });
  const timer = setTimeout(() => p.kill(), TIMEOUT);
  try {
    await Promise.all([
      completion(p, 'Supabase export ' + filename),
      pipeline(p.stdout, inspect),
      encryptStream(inspect, path.join(directory, filename), options.recipient, options)
    ]);
    if (bytes < 16 || !matched) throw Error(filename + ': expected SQL structure not found; backup not published.');
  } catch (error) { p.kill(); throw error; }
  finally { clearTimeout(timer); }
}
async function hashFile(file) {
  const info = await lstat(file);
  if (!info.isFile() || info.size < 16) throw Error('Missing or invalid encrypted backup file.');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return { bytes: info.size, sha256: hash.digest('hex') };
}
export async function createBackup(destination, options) {
  const repository = options.repository || REPO;
  const root = await privateDirectory(destination, repository);
  const recipient = fingerprint(options.recipient);
  // Reject an invalid recipient before accessing the database.
  const gpgArgs = ['--no-options', ...(options.gpgHome ? ['--homedir', options.gpgHome] : []), '--batch', '--no-tty', '--list-keys', recipient];
  const check = child(options.gpg || 'gpg', gpgArgs, { env: sanitizedGpgEnv() });
  check.stdin.end(); check.stdout.resume();
  const checkTimer = setTimeout(() => check.kill(), 10000);
  try { await completion(check, 'Public key lookup'); } finally { clearTimeout(checkTimer); }
  const startedAt = new Date().toISOString();
  const staging = await mkdtemp(path.join(root, '.partial-'));
  try {
    const files = {};
    for (const [name, flags, marker] of DUMPS) {
      await dumpEncrypted(staging, name, flags, marker, { ...options, repository, recipient });
      files[name] = await hashFile(path.join(staging, name));
    }
    const manifest = { version: 1, project: PROJECT, startedAt, completedAt: new Date().toISOString(), recipient, scope: 'database-only', files };
    await writeFile(path.join(staging, MANIFEST), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    const published = path.join(root, 'melody-voice-db-' + startedAt.replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8));
    await rename(staging, published);
    return published;
  } catch (error) {
    // Only our incomplete ciphertext directory is removed; prior backups remain untouched.
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}
export async function verifyBackup(directory, { repository = REPO, now = Date.now(), maxDays = 7, decrypt = false, gpg = 'gpg', gpgHome } = {}) {
  const root = await privateDirectory(directory, repository);
  if (path.basename(root).startsWith('.partial-')) throw Error('Incomplete backup.');
  if (!Number.isFinite(maxDays) || maxDays <= 0) throw Error('Invalid age limit.');
  const file = path.join(root, MANIFEST);
  if (!(await lstat(file)).isFile()) throw Error('Invalid backup manifest.');
  const m = JSON.parse(await readFile(file, 'utf8'));
  const date = Date.parse(m.completedAt);
  if (m.version !== 1 || m.project !== PROJECT || m.scope !== 'database-only' || !Number.isFinite(date) ||
      now - date > maxDays * 86400000 || date - now > 300000) throw Error('Backup is stale or invalid.');
  fingerprint(m.recipient);
  for (const [name] of DUMPS) {
    const p = path.join(root, name);
    const actual = await hashFile(p);
    const expected = m.files?.[name];
    if (!expected || actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256) throw Error(name + ': checksum mismatch.');
    if (decrypt) {
      const proc = child(gpg, ['--no-options', ...(gpgHome ? ['--homedir', gpgHome] : []), '--batch', '--no-tty', '--decrypt', p],
        { env: sanitizedGpgEnv() });
      proc.stdin.end();
      const timeout = setTimeout(() => proc.kill(), TIMEOUT);
      try { await Promise.all([completion(proc, 'Offline decryption ' + name), pipeline(proc.stdout, new Writable({ write(_c, _e, cb) { cb(); } }))]); }
      catch (error) { proc.kill(); throw error; } finally { clearTimeout(timeout); }
    }
  }
  return { completedAt: m.completedAt, files: DUMPS.length, decrypted: decrypt };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, directory, arg] = process.argv.slice(2);
  try {
    if (!directory || !['create', 'verify', 'decrypt-check'].includes(mode)) throw Error('Usage: node encrypted-backup.mjs create|verify|decrypt-check PRIVATE_DIRECTORY [FINGERPRINT or max-age-days]');
    if (mode === 'create') {
      const result = await createBackup(directory, { recipient: arg });
      console.log('Encrypted database backup published: ' + result);
    } else {
      const result = await verifyBackup(directory, { maxDays: arg ? Number(arg) : 7, decrypt: mode === 'decrypt-check' });
      console.log('PASS: ' + result.files + ' encrypted files verified; created ' + result.completedAt + '.');
      if (result.decrypted) console.log('All files decrypted to a discard stream; no SQL saved.');
    }
    console.log('Database only; Storage file bytes and actual restore are not verified.');
  } catch (error) {
    // Never print child stdout/stderr or a connection string.
    console.error('Backup operation failed: ' + (error.code || (error.message?.startsWith('Backup') ? error.message : 'check configuration, files, tool access or integrity.')));
    process.exitCode = 1;
  }
}
