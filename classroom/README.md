# Melody Voice Classroom

Private development workspace for the future Melody Voice online lesson room.

## Availability
- This work lives on the `classroom-dev` branch.
- Do not merge this branch into `main` until the Classroom is approved.
- Netlify production deploys from `main`; the Classroom is not part of the production site.
- Do not add a link to Classroom on the public website during development.

## Product decisions
- Audience: Melody Voice teachers and students.
- **Updated decision:** both teachers and students will have individual accounts (full account model, Option B).
- Supabase is the selected backend for Auth, Postgres database, private file storage, and selective Realtime features.
- Each teacher operates within a studio/workspace. Students join through an invitation and can be linked to the relevant studio.
- A lesson room will be associated with an authenticated lesson record; it must not rely on an unprotected public URL as its only access control.
- Planned room features: video/audio lesson, interactive piano, shared board, chat and sheet-music sharing.
- Consider a reminder email 15 minutes before a scheduled lesson.
- Initial expected scale: approximately 15 online lessons per month.

The earlier proposal that the first release would not require student accounts is superseded by the full-account decision above.

## Implementation approach
1. Build and test the classroom interface independently of the public website.
2. Keep lesson-room configuration separate from the main website.
3. Establish database schema, Row Level Security (RLS), and authorization tests before connecting existing pages to live data.
4. Preserve the existing UI and migrate from browser storage through shared data adapters.
5. Add video-room integration only after validating the interface and privacy/security model.
6. Keep API secrets, service-role keys, room secrets and email credentials in trusted server-side environment variables, never in client-side code or Git.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the target schema, access model, migration phases and security requirements.

## Local preview
From the repository root, run a static server, for example:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/classroom/`.

This remains a local UI prototype until Supabase is configured and the authentication/data migration is implemented. No live video, piano synchronization, board persistence or reminder emails are implemented yet.
