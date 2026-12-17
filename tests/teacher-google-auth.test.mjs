import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../classroom/assets/js/core/teacher-auth.js', import.meta.url), 'utf8');
const { teacherDestination, googleCallback, googleRedirect } = await import('data:text/javascript,' + encodeURIComponent(source));
test('existing teacher and owner land on their current dashboard', () => {
  for (const role of ['teacher', 'owner']) assert.equal(teacherDestination([{ role, status: 'active' }]), 'dashboard');
});
test('students cannot use teacher onboarding, including archived students', () => {
  for (const status of ['active', 'suspended', 'invited']) assert.equal(teacherDestination([{ role: 'student', status }]), 'student');
});
test('inactive staff and unknown membership cannot create a studio', () => {
  for (const role of ['owner','teacher','unexpected']) assert.equal(teacherDestination([{ role, status: 'suspended' }]), 'blocked');
});
test('only users without memberships proceed to setup', () => {
  assert.equal(teacherDestination([]), 'setup');
});
test('Google callback is recognized even after PKCE removes the code', () => {
  for (const suffix of ['?oauth=google', '?code=example']) assert.deepEqual(googleCallback(new URL('https://example.test/classroom/account.html'+suffix)), {pending:true,error:false});
  assert.deepEqual(googleCallback(new URL('https://example.test/classroom/account.html')), {pending:false,error:false});
});
test('Google errors are detected in both query and fragment', () => {
  for (const suffix of ['?error=access_denied', '#error_code=provider_error', '?error_description=denied', '#error_description=cancelled']) assert.deepEqual(googleCallback(new URL('https://example.test/classroom/account.html'+suffix)), {pending:true,error:true});
});
test('redirect uses the current origin and teacher account route', () => {
  for (const origin of ['https://classroom-dev--melody-voice.netlify.app','https://melodyvoice.no']) assert.equal(googleRedirect(origin+'/classroom/account?old=1#old'),origin+'/classroom/account.html?oauth=google');
});
test('account integration queries all memberships and requests PKCE OAuth', async () => {
  const account = await readFile(new URL('../classroom/assets/js/account.js', import.meta.url),'utf8');
  assert.match(account,/\.select\("studio_id,role,status"\)\s*\.eq\("user_id", user.id\);/);
  assert.match(account,/teacherDestination\(members\)/);
  assert.match(account,/provider: "google"/);
  assert.match(account,/skipBrowserRedirect: true/);
  assert.match(account,/callback\.error \|\| \(callback\.pending/);
});
