# Classroom frontend security rollout

Scope: `classroom-dev` only. Netlify applies the rules to `/classroom/*`; the public marketing pages are not covered.

## Enforced CSP stage

The Classroom response policy currently enforces:
- `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`;
- `script-src-attr 'none'` (blocks inline event-handler attributes);
- `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`;
- `font-src 'self' https://fonts.gstatic.com data:`.

The style policy intentionally keeps inline styles because some Classroom pages contain inline style attributes and dynamic UI styling. Font origins match the Google Fonts stylesheet and font files used by the pages. These directives were promoted from the candidate policy; they do not imply that a complete default-deny CSP is active.

## Still report-only

The complete candidate policy remains in `Content-Security-Policy-Report-Only`. In particular, `script-src` and `connect-src` are not enforced yet.

A scan of the current static HTML found executable inline script blocks on several application pages, including the student dashboard, student lesson room, teacher dashboard, teacher materials, and student materials. Enforcing the candidate `script-src` as-is would block those bootstraps. Do not add `unsafe-inline` or `unsafe-eval` to script-src to silence reports. First externalize the blocks or add reviewed, exact CSP hashes, then inventory dynamic imports and all runtime network origins.

The candidate also retains broad HTTPS frame/resource allowances for the existing 8x8, YouTube, external resource, PDF, and media integrations. Narrow these only after real-browser tests on teacher and student flows.

No CSP report collector is configured. Report-Only violations are currently visible in browser developer tools only.

## Release checks

Before promoting `script-src` or `connect-src`: test teacher and student sessions in Chromium, Firefox, and WebKit; verify authentication, camera/microphone, 8x8 room, PDF viewing, uploads, external materials, YouTube, piano samples, Realtime, and reconnect behavior; inspect console CSP violations; and verify deployed response headers with `curl`.

## XSS

Use `core/security.js` `escapeHtml` only in HTML text/quoted-attribute contexts; prefer `textContent` for plain text. Validate external URLs independently before setting `href`/`src`. Existing arbitrary HTTPS links may still lead to phishing sites; HTTPS validation is not reputation screening. RLS remains the server-side boundary.

Tests: `npm run check`; `tests/frontend-security.test.mjs` covers escaping, URL rejection, material link source guards, basic Realtime validation and lifecycle, and the staged header configuration. These are not a full authenticated penetration test.
