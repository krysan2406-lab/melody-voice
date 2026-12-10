# Melody Voice Classroom

Private development workspace for the Melody Voice online music lesson platform.

## Availability and branch safety
- All Classroom work lives on `classroom-dev`.
- Do not merge this branch into `main` until the Classroom is explicitly approved.
- Netlify production deploys from `main`; use the Classroom branch deploy preview for testing.
- Do not add a link to Classroom on the public website during development.

## Product decisions
- Teachers and students have individual authenticated accounts.
- Supabase is the backend for Auth, Postgres, private file storage, and selective Realtime features.
- Each teacher operates within a studio/workspace. Students join through an invitation and can be linked to the relevant studio.
- A lesson room is associated with an authenticated scheduled lesson and is protected by a server-issued JaaS JWT.
- The lesson workspace must keep participant video visible while the selected teaching tool is open.

## Current lesson-room implementation
- `classroom/lesson.html` is the canonical route opened by teacher and student calendars.
- The canonical room uses the low-level `lib-jitsi-meet` SDK from JaaS, not the older Jitsi IFrame API.
- `supabase/functions/create-lesson-room-token` verifies the signed-in user's access to the scheduled lesson and issues a short-lived JaaS JWT.
- The room mixes the local microphone and sampled piano audio into the outgoing Jitsi audio track.
- The virtual piano currently covers C4–B5 and supports pointer and computer-keyboard input. Piano audio is mixed into the outgoing JaaS audio track, so a note played by either participant is heard by both; Realtime Broadcast separately synchronizes key highlighting and held-note recovery.
- Shared PDF scores are loaded from the private `classroom-materials` bucket. PDF page changes and drawing previews are broadcast to the other participant; completed strokes are persisted in `lesson_workspace_strokes`.
- Workspace mode changes (video, piano, PDF, external link) are synchronized between participants.
- YouTube links use the IFrame Player API when embedding is allowed. Play, pause, seek position, and low-frequency playback correction are synchronized between both participants; the last participant to control playback becomes the current sync source. A video owner may disable embedding, in which case neither the IFrame API nor in-room playback sync can bypass that restriction.
- The JaaS room name is deterministic from the scheduled lesson ID (`lesson-<lesson id>`), so teacher and linked student joining the same lesson enter the same live conference.
- Supabase Realtime Presence tracks which lesson participant is connected. The client clears that participant's held-note visuals and unfinished PDF stroke previews when they leave.
- On reconnect or late join, participants request a one-time snapshot of currently held piano keys; key presses themselves remain Broadcast events rather than high-frequency Presence updates.
- The status badge distinguishes an active teacher/student pair from waiting for the other role.
- The earlier IFrame-based room remains in `lesson-room.js` for reference; it must not be loaded by the canonical `lesson.html` route.
- `lesson-native-prototype.html` is retained as a development reference. Make functional changes through the canonical route and its shared modules.

## Known limitations before product release
- Real two-account testing is still required for camera, microphone, incoming audio, piano audio mixing, Realtime reconnects, and PDF permissions.
- External MIDI keyboard input, vocal analysis, the full Warm-ups exercise library, and a synchronized audio player are not yet complete product features.
- Some external websites block iframe embedding; the room offers opening the resource in a separate tab as a fallback.
- Browser autoplay/device permissions and mobile Safari audio behavior must be tested on real devices.

## Technical checks
- Run `npm run check` from the repository root.
- GitHub Actions runs the same code-quality checks on `classroom-dev`.
- These checks validate syntax, markup IDs, local references, and static room wiring. They do not replace live two-participant browser testing.

## Local preview
From the repository root, run a static server, for example:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/classroom/`. A live lesson requires the configured development Supabase project, an authenticated account, JaaS credentials, and an existing scheduled lesson.
