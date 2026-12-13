# Student invitation flow

The invitation endpoint is deployed as a Supabase Edge Function.

## Required Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets:

- `RESEND_API_KEY` — API key from Resend.
- `RESEND_FROM_EMAIL` — verified sender, e.g. `Melody Voice <classroom@your-verified-domain>`.
- `APP_BASE_URL` — deployed site origin, e.g. `https://www.melodyvoice.no`.

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions.

## Endpoint

`POST /functions/v1/create-student-invitation`

Requires a signed-in teacher/owner JWT.

JSON body:
```json
{ "studio_id": "UUID", "email": "student@example.com", "subjects": ["voice"] }
```

The function checks the caller's JWT, validates one or both requested teaching subjects, asks the database to verify active staff membership and that the studio offers those subjects, creates a random 256-bit token, stores only its SHA-256 digest plus the subject selection, then sends an email. When the student accepts, the selected subjects are copied to `student_profiles.subjects`. Pending invitations for the same email/studio are revoked before a new one is created. If email delivery fails, the newly created invitation is revoked.

## Accepting

After sign-in and email confirmation, the authenticated client calls:

```js
const { data, error } = await supabase.rpc("accept_student_invitation", {
  p_token: tokenFromUrl,
});
```

The database atomically validates the token, email, expiry and single-use status, creates the student membership and profile, and marks the invitation accepted. The token is bound to the invited email; the signed-in account must use that exact email.

## Security notes

- Raw invitation tokens are never stored in Postgres.
- Invitation rows live in the non-public `private` schema.
- Invitation create/revoke RPCs are executable only by `service_role`.
- Acceptance is executable only by authenticated users and checks `auth.uid()`.
- Do not expose the service-role key to browser code or commit it to Git.
