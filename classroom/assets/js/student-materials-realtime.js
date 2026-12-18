import { createRealtimeStatusHandler } from "./core/realtime-status.js";

// Keep studio-scoped rows separate from per-student read receipts. The
// student_material_reads table has no studio_id column, so its filter must
// never share a subscription registration with studio_id-filtered tables.
export function createStudentMaterialsRealtimeChannels(client, {
  studioId,
  studentId,
  onRefresh,
  onDisconnected
}) {
  if (!client || typeof client.channel !== "function") {
    throw new TypeError("A Supabase client is required.");
  }
  if (!studioId || !studentId || typeof onRefresh !== "function") {
    throw new TypeError("Studio, student, and refresh callback are required.");
  }

  const materialsChannel = client
    .channel("student-materials:" + studentId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_materials",
      filter: "studio_id=eq." + studioId
    }, onRefresh)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_material_assignments",
      filter: "studio_id=eq." + studioId
    }, onRefresh)
    .subscribe(createRealtimeStatusHandler({
      onConnected: onRefresh,
      onDisconnected
    }));

  const readsChannel = client
    .channel("student-material-reads:" + studentId)
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "student_material_reads",
      filter: "student_profile_id=eq." + studentId
    }, onRefresh)
    .subscribe(createRealtimeStatusHandler({
      onConnected: onRefresh,
      onDisconnected
    }));

  return [materialsChannel, readsChannel];
}
