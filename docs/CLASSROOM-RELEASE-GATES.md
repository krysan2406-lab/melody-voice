# Classroom release gates

Development only: classroom-dev, Supabase project melody-voice-classroom-dev. No production project has been provisioned. The Netlify guard rejects production-context builds of this branch; it does not alter main or remote Netlify settings. Do not remove the guard until a separate production project, credentials, redirect URLs, email configuration, backups and release tests are verified.

Browser checks run on local static files with mocked missing sessions and external network blocked. These are smoke/UI regression tests, NOT proof of real Auth, database, RLS, Realtime, file upload or video flows. CI runs Chromium, Firefox and mobile WebKit. To run locally: npm install --no-save --package-lock=false @playwright/test@1.58.2; npx playwright install chromium firefox webkit; npx playwright test. The pinned version is installed for CI only; a dependency lockfile remains to be generated on a network-enabled environment.

Release blockers: real teacher/student onboarding with dedicated test accounts, cross-tenant RLS negative tests, lesson lifecycle and packages, messages, upload/download, invitation delivery, room authorization, database replay on a disposable local Supabase instance, and independent production infrastructure. Never use real student accounts or production data for destructive tests.

CI status is not a deployment gate by itself. Configure required status checks and deployment controls before release.
