import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const teacherPages = [
  "teacher-dashboard.html",
  "teacher-calendar.html",
  "teacher-students.html",
  "teacher-materials.html",
  "teacher-messages.html",
  "teacher-packages.html",
  "teacher-revenue.html",
  "teacher-subscription.html",
  "teacher-settings.html"
];

const studentPages = [
  "dashboard.html",
  "student-calendar.html",
  "student-materials.html",
  "student-messages.html",
  "settings.html",
  "help-support.html"
];

test("teacher page logos return to the teacher dashboard", () => {
  for (const page of teacherPages) {
    const html = read(`classroom/${page}`);
    assert.match(html, /<a href="\.\/teacher-dashboard\.html#overview" class="brand-mark"/, page);
    assert.doesNotMatch(html, /<a href=["']\s*["'] class=["']brand-mark["']/, page);
  }
});

test("student page logos return to the student dashboard", () => {
  for (const page of studentPages) {
    const html = read(`classroom/${page}`);
    assert.match(html, /<a href="\.\/dashboard\.html#overview" class="brand-mark"/, page);
    assert.doesNotMatch(html, /<a href=["']\s*["'] class=["']brand-mark["']/, page);
  }
});

test("teacher name and avatar are persisted in the database and reloaded after login", () => {
  const settings = read("classroom/teacher-settings.html");
  const avatar = read("classroom/assets/js/teacher-profile-avatar.js");
  const migration = read("supabase/migrations/20270101195301_restrict_student_profile_identity_updates.sql");
  const storageMigration = read("supabase/migrations/20270101195439_restrict_teacher_avatar_storage_writes.sql");
  assert.match(settings, /from\(["']profiles["']\)\.select\(["']display_name, avatar_path["']\)/);
  assert.match(settings, /update\(\{display_name:displayName\}\)/);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /sm\.role in \('owner', 'teacher'\)/);
  assert.match(migration, /PROFILE_IDENTITY_UPDATE_STAFF_ONLY/);
  assert.match(storageMigration, /teacher_avatar_insert_own/);
  assert.match(storageMigration, /teacher_avatar_delete_own/);
  assert.match(storageMigration, /sm\.role in \('owner', 'teacher'\)/);
  assert.match(settings, /storage\.from\(["']teacher-avatars["']\)\.upload/);
  assert.match(settings, /from\(["']profiles["']\)\s*\.update\(\{avatar_path:uploadedPath\}\)/);
  assert.match(settings, /from\(["']profiles["']\)\s*\.update\(\{avatar_path:null\}\)/);
  assert.match(avatar, /\.select\(["']display_name, avatar_path["']\)/);
  assert.match(avatar, /renderTeacherAvatar\(data\?\.avatar_path/);
});
