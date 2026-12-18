-- The legacy teacher_note field was locked to the empty string and was
-- not used by the Classroom client. Keeping it on the Realtime-published
-- lessons table exposed an unnecessary private-note surface to authenticated
-- users. Remove the empty legacy column; future teacher-only notes must live
-- behind a private table and teacher-authorized RPC.
ALTER TABLE public.lessons
  DROP CONSTRAINT IF EXISTS lessons_legacy_teacher_note_empty;

ALTER TABLE public.lessons
  DROP COLUMN IF EXISTS teacher_note;
