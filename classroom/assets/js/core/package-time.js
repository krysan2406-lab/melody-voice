export function formatPackageTime(milliseconds, locale = null) {
  const language = locale || (typeof document !== "undefined" ? document.documentElement.lang : "no");
  const units = language.startsWith("uk") ? ["год","хв","с"] : language.startsWith("ru") ? ["ч","мин","с"] : language.startsWith("en") ? ["hr","min","sec"] : ["t","min","sek"];
  const value = Math.max(0, Math.floor(Number(milliseconds) || 0));
  const totalSeconds = Math.floor(value / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (hours) parts.push(`${hours} ${units[0]}`);
  if (minutes || hours) parts.push(`${minutes} ${units[1]}`);
  if (seconds || (!hours && !minutes)) parts.push(`${seconds} ${units[2]}`);
  return parts.join(" ");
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
