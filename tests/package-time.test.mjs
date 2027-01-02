import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculatePackageTimeBalances, formatPackageTime, suggestPackageLessonDuration } from "../classroom/assets/js/core/package-time.js";

test("package balances subtract actual milliseconds and reserve scheduled lesson durations", () => {
  const packages = [{ id: "p1", total_ms: 7_200_000 }];
  const ledger = [
    { package_id: "p1", entry_type: "debit", quantity_ms: 811_129 },
    { package_id: "p1", entry_type: "credit", quantity_ms: 300_000 }
  ];
  const lessons = [
    { package_id: "p1", status: "scheduled", duration_minutes: 35 },
    { package_id: "p1", status: "cancelled", duration_minutes: 30 },
    { package_id: "p1", status: "completed", duration_minutes: 30 }
  ];
  const result = calculatePackageTimeBalances(packages, ledger, lessons);
  assert.equal(result.balances.get("p1"), 6_688_871);
  assert.equal(result.reservations.get("p1"), 2_100_000);
  assert.equal(result.available.get("p1"), 4_588_871);
});

test("package time formatting displays whole minutes without seconds", () => {
  assert.equal(formatPackageTime(6_388_871), "106 min");
  assert.equal(formatPackageTime(2_100_000), "35 min");
  assert.equal(formatPackageTime(59_999), "0 min");
  assert.equal(formatPackageTime(119_999), "1 min");
  assert.equal(formatPackageTime(0), "0 min");
  assert.equal(formatPackageTime(6_388_871, "uk-UA"), "106 хв");
  assert.equal(formatPackageTime(6_388_871, "ru-RU"), "106 мин");
  assert.equal(formatPackageTime(6_388_871, "en-GB"), "106 min");
});

test("packages without matching ledger or reservations retain their full time balance", () => {
  const result = calculatePackageTimeBalances([{ id: "empty", total_ms: 5_400_000 }]);
  assert.equal(result.balances.get("empty"), 5_400_000);
  assert.equal(result.reservations.get("empty"), 0);
  assert.equal(result.available.get("empty"), 5_400_000);
});

test("student and teacher package summaries use the same minute ledger and scheduled reservations", () => {
  const packages = [{ id: "p-hour", total_ms: 600 * 60_000 }];
  const ledger = [
    { package_id: "p-hour", entry_type: "debit", quantity_ms: 210 * 60_000 },
    { package_id: "p-hour", entry_type: "credit", quantity_ms: 30 * 60_000 }
  ];
  const lessons = [
    { package_id: "p-hour", status: "scheduled", duration_minutes: 45 },
    { package_id: "p-hour", status: "cancelled", duration_minutes: 60 },
    { package_id: "p-hour", status: "completed", duration_minutes: 30 }
  ];

  const shared = calculatePackageTimeBalances(packages, ledger, lessons);
  const teacherRemaining = shared.balances.get("p-hour");
  const studentRemaining = shared.balances.get("p-hour");
  const worked = Math.max(0, packages[0].total_ms - studentRemaining);

  assert.equal(teacherRemaining, 420 * 60_000);
  assert.equal(studentRemaining, teacherRemaining);
  assert.equal(worked, 180 * 60_000);
  assert.equal(shared.reservations.get("p-hour"), 45 * 60_000);
  assert.equal(shared.available.get("p-hour"), 375 * 60_000);
});

test("partial lesson charges are reflected as exact minutes rather than whole lesson counts", () => {
  const result = calculatePackageTimeBalances(
    [{ id: "partial", total_ms: 10 * 60 * 60_000 }],
    [{ package_id: "partial", entry_type: "debit", quantity_ms: 37 * 60_000 }],
    []
  );
  assert.equal(result.balances.get("partial"), 563 * 60_000);
  assert.equal(formatPackageTime(result.balances.get("partial")), "563 min");
});


test("package balances preserve signed overdrawn minutes for both teacher and student",()=>{
  const packages=[{id:"p-overdrawn",total_ms:60*60_000}];
  const ledger=[{package_id:"p-overdrawn",entry_type:"debit",quantity_ms:75*60_000}];
  const shared=calculatePackageTimeBalances(packages,ledger,[]);
  const teacherBalance=shared.balances.get("p-overdrawn");
  const studentBalance=shared.balances.get("p-overdrawn");
  assert.equal(teacherBalance,-15*60_000);
  assert.equal(studentBalance,teacherBalance);
});

test("student package view uses shared signed balances and keeps paid completed packages visible",()=>{
  const student=readFileSync(new URL("../classroom/assets/js/student-calendar-live.js",import.meta.url),"utf8");
  const teacher=readFileSync(new URL("../classroom/assets/js/teacher-packages-live.js",import.meta.url),"utf8");
  assert.ok(student.includes("const remainingMs = Number(packageTime.balances.get(pkg.id) ?? 0)"));
  assert.ok(student.includes("const workedMs = Math.max(0, totalMs - remainingMs)"));
  assert.ok(student.includes('pkg.payment_status === "paid" && pkg.status !== "cancelled"'));
  assert.ok(student.includes("pkg.remainingMs < 0"));
  assert.ok(teacher.includes("state.balances.has(pkg.id) ? Number(state.balances.get(pkg.id))"));
  assert.ok(student.includes("calculatePackageTimeBalances(packages, ledger, lessons)"));
  assert.ok(teacher.includes("calculatePackageTimeBalances(packages, ledger, plannedLessons)"));
});


test("package duration is suggested from unreserved time in five-minute increments",()=>{
  assert.equal(suggestPackageLessonDuration(30*60_000,30,45),30);
  assert.equal(suggestPackageLessonDuration(15*60_000,30,45),15);
  assert.equal(suggestPackageLessonDuration(17*60_000,30,45),15);
  assert.equal(suggestPackageLessonDuration(60*60_000,30,45),30);
  assert.equal(suggestPackageLessonDuration(4*60_000,30,45),null);
  assert.equal(suggestPackageLessonDuration(0,30,45),null);
});

test("teacher calendar exposes paid packages even when all remaining minutes are reserved",()=>{
  const source=readFileSync(new URL("../classroom/assets/js/teacher-calendar-live.js",import.meta.url),"utf8");
  const start=source.indexOf("function packagesForStudent");
  const end=source.indexOf("function packagesWithAvailableTime",start);
  const selector=source.slice(start,end);
  assert.ok(selector.includes('pkg.status==="active" && pkg.payment_status==="paid"'));
  assert.ok(!selector.includes("packageAvailability(pkg,exceptLessonId).available>0"));
  assert.ok(source.includes('translateCalendar("alt reservert i kalenderen")'));
  assert.ok(source.includes('const firstAvailable=list.find(pkg=>packageAvailability(pkg,state.editingLessonId).available>0)'));
  assert.ok(source.includes("suggestPackageLessonDuration"));
});

test("student selection uses the package's available balance to suggest a custom lesson duration",()=>{
  const source=readFileSync(new URL("../classroom/assets/js/teacher-calendar-live.js",import.meta.url),"utf8");
  assert.ok(source.includes("const packageChoice=candidates.find(pkg=>choosePackageDuration(pkg,student.default_lesson_duration_minutes)!==null)"));
  assert.ok(source.includes("const suggested=choosePackageDuration(packageChoice,student.default_lesson_duration_minutes)"));
  assert.ok(source.includes('host?.querySelector("[data-duration-custom]")?.remove()'));
});
