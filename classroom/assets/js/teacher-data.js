import { supabase } from "./core/supabase-client.js";

import { readPages, readInBatches } from "./core/query-pages.js";
import { calculatePackageTimeBalances } from "./core/package-time.js?v=20261219-package-time1";
export { readPages };

export function loadUpcomingLessons(studioId) {
  const now = new Date().toISOString();
  return readPages(() => supabase.from("lessons").select("id, student_profile_id, starts_at")
    .eq("studio_id", studioId).eq("status", "scheduled").gte("starts_at", now)
    .order("starts_at").order("id"));
}

export async function loadActivePackages(studioId) {
  const packages = await readPages(() => supabase.from("lesson_packages")
    .select("id, student_profile_id, subject, duration_minutes, total_lessons, total_ms, payment_status, status")
    .eq("studio_id", studioId).eq("status", "active").eq("payment_status", "paid").order("id"));
  const ids = packages.map(pkg => pkg.id);
  const [ledger, lessons] = await Promise.all([
    ids.length ? readInBatches(ids, batch => supabase.from("lesson_package_ledger")
      .select("id, package_id, entry_type, quantity_ms").eq("studio_id", studioId)
      .in("package_id", batch).order("id")) : [],
    ids.length ? readPages(() => supabase.from("lessons")
      .select("package_id, duration_minutes, status").eq("studio_id", studioId)
      .eq("status", "scheduled").in("package_id", ids).order("id")) : []
  ]);
  const { balances, reservations, available } = calculatePackageTimeBalances(packages, ledger, lessons);
  return { packages, balances, reservations, available };
}
