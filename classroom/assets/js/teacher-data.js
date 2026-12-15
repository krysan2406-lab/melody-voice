import { supabase } from "./core/supabase-client.js";

import { readPages, readInBatches } from "./core/query-pages.js";
export { readPages };

export function loadUpcomingLessons(studioId) {
  const now = new Date().toISOString();
  return readPages(() => supabase.from("lessons").select("id, student_profile_id, starts_at")
    .eq("studio_id", studioId).eq("status", "scheduled").gte("starts_at", now)
    .order("starts_at").order("id"));
}

export async function loadActivePackages(studioId) {
  const packages = await readPages(() => supabase.from("lesson_packages")
    .select("id, student_profile_id, subject, total_lessons, payment_status, status")
    .eq("studio_id", studioId).eq("status", "active").eq("payment_status", "paid").order("id"));
  const balances = new Map(packages.map(pkg => [pkg.id, Number(pkg.total_lessons)]));
  const ledger = await readInBatches(packages.map(pkg => pkg.id), batch => supabase.from("lesson_package_ledger")
    .select("id, package_id, entry_type, quantity").eq("studio_id", studioId)
    .in("package_id", batch).order("id"));
  for (const entry of ledger) {
    balances.set(entry.package_id, balances.get(entry.package_id) +
      (entry.entry_type === "debit" ? -Number(entry.quantity) : Number(entry.quantity)));
  }
  return { packages, balances };
}
