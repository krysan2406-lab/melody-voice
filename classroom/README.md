# Melody Voice Classroom

Private development workspace for the future Melody Voice online lesson room.

## Availability
- This work lives on the `classroom-dev` branch.
- Do not merge this branch into `main` until the Classroom is approved.
- Netlify production deploys from `main`; the Classroom is not part of the production site.
- Do not add a link to Classroom on the public website during development.

## Product decisions already established
- Audience: Melody Voice teacher and students.
- First release should not require personal student accounts.
- A lesson is opened through a private lesson link.
- Planned room features: video/audio lesson, interactive piano, shared board, chat and sheet-music sharing.
- Consider a reminder email 15 minutes before a scheduled lesson.
- Initial expected scale: approximately 15 online lessons per month.

## Proposed implementation approach
1. Build and test the classroom interface independently of the public website.
2. Keep lesson-room configuration separate from the main website.
3. Add video-room integration only after validating the interface and privacy/security model.
4. Treat lesson links as private access credentials; do not expose them in public pages or source control.
5. Keep any future API keys, room secrets and email credentials in environment variables, never in client-side code or Git.

## Local preview
From the repository root, run a static server, for example:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/classroom/`.

This is only a local UI prototype. No live video, messaging, piano synchronization, board persistence or reminder emails are implemented yet.
