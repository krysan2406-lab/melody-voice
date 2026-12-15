# Classroom frontend security rollout

Scope: classroom-dev only. No database changes. Public marketing site is not covered by the Classroom header rules.

## Enforced baseline
Netlify `_headers` applies to /classroom/* and a basic baseline to /classroom. Disallows object embeds, foreign base URLs, framing by other sites, and cross-origin form submission. Enables MIME sniffing protection and limits permissions. HSTS is host-wide in browser semantics even when emitted only on Classroom responses.

## Report-only candidate
The stricter CSP is deliberately not enforced yet. Existing inline scripts, inline styles, dynamic imports, third-party WebRTC/YouTube and piano sample origins need real-browser validation. No report collector is configured: violations are visible in browser developer tools only. Arbitrary HTTPS external resources remain supported inside the existing sandboxed iframe; frame-src https: is intentional for compatibility. YouTube is handled by the existing dedicated integration.

Before enforcing: extract or hash inline scripts; inventory actual network origins including piano samples and media/CDN workers; test teacher and student sessions on Chromium, Firefox, WebKit with camera, microphone, PDF, uploads, links, and synchronized playback; verify deployed response headers with curl; confirm no unexpected CSP violations; narrow allowed origins. Do not apply unsafe-inline or unsafe-eval to script-src merely to suppress reports.

## XSS
Use core/security.js escapeHtml only in HTML text/quoted attribute contexts; prefer textContent for plain text. Validate external URLs independently before setting href/src. Existing arbitrary HTTPS links may still lead to phishing sites; HTTPS validation is not reputation screening. RLS remains the server-side boundary.

Tests: npm run check; tests/frontend-security.test.mjs covers escaping, URL rejection, material link source guards, basic Realtime validation and lifecycle, header configuration. These are not a full authenticated penetration test.
