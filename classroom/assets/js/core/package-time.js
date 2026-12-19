export function formatPackageTime(milliseconds, locale = "nb-NO") {
  const value = Math.max(0, Math.floor(Number(milliseconds) || 0));
  const totalSeconds = Math.floor(value / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (hours) parts.push(`${hours} t`);
  if (minutes || hours) parts.push(`${minutes} min`);
  if (seconds || (!hours && !minutes)) parts.push(`${seconds} sek`);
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
