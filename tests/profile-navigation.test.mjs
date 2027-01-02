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
  "student-lesson-room.html",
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
  const avatarPathMigration = read("supabase/migrations/20270101195805_enforce_teacher_avatar_path_ownership.sql");
  assert.match(settings, /from\(["']profiles["']\)\.select\(["']display_name, avatar_path["']\)/);
  assert.match(settings, /update\(\{display_name:displayName\}\)/);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /sm\.role in \('owner', 'teacher'\)/);
  assert.match(migration, /PROFILE_IDENTITY_UPDATE_STAFF_ONLY/);
  assert.match(storageMigration, /teacher_avatar_insert_own/);
  assert.match(storageMigration, /teacher_avatar_delete_own/);
  assert.match(storageMigration, /sm\.role in \('owner', 'teacher'\)/);
  assert.match(avatarPathMigration, /PROFILE_AVATAR_PATH_OWNER_MISMATCH/);
  assert.match(avatarPathMigration, /split_part\(new\.avatar_path, '\/', 1\)/);
  assert.match(settings, /storage\.from\(["']teacher-avatars["']\)\.upload/);
  assert.match(settings, /from\(["']profiles["']\)\s*\.update\(\{avatar_path:uploadedPath\}\)/);
  assert.match(settings, /from\(["']profiles["']\)\s*\.update\(\{avatar_path:null\}\)/);
  assert.match(avatar, /\.select\(["']display_name, avatar_path["']\)/);
  assert.match(avatar, /renderTeacherAvatar\(data\?\.avatar_path/);
});

test("student identity is loaded from persisted profiles after authentication", () => {
  const pageAuth = read("classroom/assets/js/student-page-auth.js");
  const authContext = read("classroom/assets/js/student-auth-context.js");
  assert.match(pageAuth, /initializeStudentPage\(\)/);
  assert.match(authContext, /from\(["']profiles["']\)/);
  assert.match(authContext, /from\(["']student_profiles["']\)/);
  assert.match(authContext, /preferred_name\?\.trim\(\)/);
  assert.match(authContext, /applyStudentIdentity\(context\)/);
});

test("teacher package history includes archived students and completed packages", () => {
  const packages = read("classroom/assets/js/teacher-packages-live.js");
  assert.match(packages, /state\\.historicalStudents = await readPages/);
  assert.match(packages, /from\\(["']student_profiles["']\\)[\\s\\S]*?eq\\(["']studio_id["'],\\s*state\\.studioId\\)/);
  assert.match(packages, /const packages = await readPages[\\s\\S]*?from\\(["']lesson_packages["']\\)[\\s\\S]*?eq\\(["']studio_id["'],\\s*state\\.studioId\\)/);
  const packageQuery = packages.slice(packages.indexOf('.from("lesson_packages")'), packages.indexOf("state.packages = packages"));
  assert.ok(packageQuery.length > 0, "package query must be present");
  assert.doesNotMatch(packageQuery, /\\.eq\\(["']status["'],\\s*["']active["']\\)/);
  assert.match(packages, /const archived = !isActiveStudent\\(pkg\\)/);
  assert.match(packages, /statusFilter === ["']completed["'] && isCompleted\\(pkg\\)/);
});
