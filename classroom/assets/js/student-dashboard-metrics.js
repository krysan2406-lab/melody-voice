// Dashboard metrics share the student's authenticated context. Only the materials
// metric needs its own read and subscription; lessons and messages reuse their loaders.
import { supabase } from "./core/supabase-client.js";
import { renderSharedOdometer } from "./shared-odometer.js?v=20261216-student1";
import { getStudentContext } from "./student-auth-context.js?v=20261218-bodyemailfix1";
import { createQueuedRefresh, bindRefreshLifecycle } from "./core/refresh-lifecycle.js";

export function setStudentMetric(id, value) {
  const node = document.getElementById(id);
  if (!node) return;
  if (!Number.isSafeInteger(value) || value < 0) {
    markStudentMetricError(id);
    return;
  }
  renderSharedOdometer(node, value, { fullCycle: true });
  node.dataset.metricState = "ready";
  node.setAttribute("aria-busy", "false");
  node.removeAttribute("title");
}

export function markStudentMetricError(id) {
  const node = document.getElementById(id);
  if (!node) return;
  // Preserve the last known value on a failed refresh rather than turning it into zero.
  node.dataset.metricState = "error";
  node.setAttribute("aria-busy", "false");
  node.title = "Kunne ikke hente";
}

async function initMaterialMetric() {
  const id = "studentMaterialCount";
  if (!document.getElementById(id)) return;
  const context = await getStudentContext();
  if (!context) { markStudentMetricError(id); return; }
  const refresh = createQueuedRefresh(async () => {
    try {
      // Match the student materials library: studio filter plus student RLS, which
      // includes materials assigned or published to this student and their uploads.
      const { count, error } = await supabase.from("classroom_materials")
        .select("id", { count: "exact", head: true })
        .eq("studio_id", context.studioId);
      if (error) throw error;
      setStudentMetric(id, count);
    } catch (error) {
      markStudentMetricError(id);
      console.warn("Student material metric refresh failed", { message: error?.message });
    }
  });
  await refresh();
  const channel = supabase.channel("student-dashboard-material-count:" + context.studentId)
    .on("postgres_changes", { event: "*", schema: "public", table: "classroom_materials", filter: "studio_id=eq." + context.studioId }, refresh)
    .on("postgres_changes", { event: "*", schema: "public", table: "classroom_material_assignments", filter: "studio_id=eq." + context.studioId }, refresh)
    .subscribe(status => { if (status === "SUBSCRIBED") refresh(); });
  bindRefreshLifecycle(supabase, channel, refresh);
}

initMaterialMetric().catch(error => {
  markStudentMetricError("studentMaterialCount");
  console.warn("Student material metric initialization failed", { message: error?.message });
});
