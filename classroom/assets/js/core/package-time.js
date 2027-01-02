// Package balances remain precise in storage; the interface displays whole minutes only.
// Floor the value so we never display more time than is actually available.
export function formatPackageTime(milliseconds, locale = null) {
  const language = locale || (typeof document !== "undefined" ? document.documentElement.lang : "no");
  const unit = language.startsWith("uk") ? "хв" : language.startsWith("ru") ? "мин" : language.startsWith("en") ? "min" : "min";
  const minutes = Math.floor(Math.max(0, Number(milliseconds) || 0) / 60000);
  return `${minutes} ${unit}`;
}
export function calculatePackageTimeBalances(packages = [], ledger = [], lessons = []) {
  const balances = new Map(packages.map(pkg => [pkg.id, Math.max(0, Number(pkg.total_ms) || 0)]));
  for (const entry of ledger) {
    const current = balances.get(entry.package_id);
    if (current === undefined) continue;
    const amount = Math.max(0, Number(entry.quantity_ms) || 0);
    balances.set(entry.package_id, current + (entry.entry_type === "debit" ? -amount : amount));
  }

  const reservations = new Map(packages.map(pkg => [pkg.id, 0]));
  for (const lesson of lessons) {
    if (lesson.status !== "scheduled" || !lesson.package_id || !reservations.has(lesson.package_id)) continue;
    reservations.set(lesson.package_id,
      reservations.get(lesson.package_id) + Math.max(0, Number(lesson.duration_minutes) || 0) * 60000);
  }

  const available = new Map();
  for (const pkg of packages) {
    available.set(pkg.id, (balances.get(pkg.id) || 0) - (reservations.get(pkg.id) || 0));
  }
  return { balances, reservations, available };
}

/**
 * Suggest a safe lesson duration from the package's currently unreserved balance.
 * Durations are rounded down to five-minute increments and never exceed the package's nominal lesson length.
 */
export function suggestPackageLessonDuration(availableMs, packageDuration, studentDuration = 45) {
  const availableMinutes = Math.floor(Math.max(0, Number(availableMs) || 0) / 300000) * 5;
  const nominalMinutes = Number(packageDuration) || Number(studentDuration) || 45;
  if (availableMinutes <= 0) return null;
  return Math.min(availableMinutes, nominalMinutes);
}
