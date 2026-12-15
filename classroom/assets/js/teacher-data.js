import { supabase } from "./core/supabase-client.js";

// Use deterministic pagination to avoid silently losing rows at the API limit.
export async function readPages(makeQuery) {
  const result = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await makeQuery().range(offset, offset + size - 1);
    if (error) throw error;
    result.push(...(data || []));
    if (!data || data.length < size) return result;
  }
}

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
  // Chunk IN filters to keep request URLs bounded.
  for (let offset = 0; offset < packages.length; offset += 100) {
    const batch = packages.slice(offset, offset + 100).map(pkg => pkg.id);
    const ledger = await readPages(() => supabase.from("lesson_package_ledger")
      .select("id, package_id, entry_type, quantity").eq("studio_id", studioId)
      .in("package_id", batch).order("id"));
    for (const entry of ledger) {
      balances.set(entry.package_id, balances.get(entry.package_id) +
        (entry.entry_type === "debit" ? -Number(entry.quantity) : Number(entry.quantity)));
    }
  }
  return { packages, balances };
}
