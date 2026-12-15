import fs from 'node:fs';

const devRef = 'ljnxozzpbbrtwhthjsdi';
const source = fs.readFileSync(new URL('../classroom/assets/js/core/supabase-client.js', import.meta.url), 'utf8');
const url = source.match(/export const SUPABASE_URL\s*=\s*"([^"]+)"/)?.[1];
if (!url) throw new Error('Classroom Supabase URL could not be verified');
const host = new URL(url).hostname;
const context = process.env.CONTEXT || '';
const branch = process.env.BRANCH || '';
// A production build must never publish Classroom configured against development.
if (context === 'production') {
  throw new Error('Classroom production deployment blocked: no approved production Supabase project is configured.');
}
if (branch && branch !== 'classroom-dev' && context === 'branch-deploy') {
  throw new Error('Classroom development branch deployment is restricted to classroom-dev.');
}
if (host !== devRef + '.supabase.co') {
  throw new Error('Unexpected Supabase project for classroom development.');
}
if (/sb_secret_|SUPABASE_SERVICE_ROLE_KEY/.test(source)) {
  throw new Error('Privileged key must not be included in the browser client.');
}
console.log('Classroom deployment guard: development configuration verified.');
