import test from "node:test";
import assert from "node:assert/strict";
import { calculatePackageTimeBalances, formatPackageTime } from "../classroom/assets/js/core/package-time.js";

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
  const studentRemaining = Math.max(0, shared.balances.get("p-hour") || 0);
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
