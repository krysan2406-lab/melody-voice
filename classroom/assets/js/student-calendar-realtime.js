import { createRealtimeStatusHandler } from "./core/realtime-status.js";

// Keep student-scoped subscriptions separate from the studio-scoped ledger.
// lesson_package_ledger has no student_profile_id column, so mixed filters
// on one channel can be rejected by Realtime's subscription filter validator.
export function createStudentCalendarRealtimeChannels(client, {
  studentId,
  studioId,
  onRefresh,
  onConnected,
  onDisconnected,
  onOther
}) {
  if (!client || typeof client.channel !== "function") {
    throw new TypeError("A Supabase client is required.");
  }
  if (!studentId || !studioId || typeof onRefresh !== "function") {
    throw new TypeError("Student, studio, and refresh callback are required.");
  }

  const statusHandler = () => createRealtimeStatusHandler({
    onConnected,
    onDisconnected,
    onOther
  });

  const studentChannel = client
    .channel("student-classroom:" + studentId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "lessons",
      filter: "student_profile_id=eq." + studentId
    }, onRefresh)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "lesson_packages",
      filter: "student_profile_id=eq." + studentId
    }, onRefresh)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "student_notifications",
      filter: "student_profile_id=eq." + studentId
    }, onRefresh)
    .subscribe(statusHandler());

  const ledgerChannel = client
    .channel("student-package-ledger:" + studentId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "lesson_package_ledger",
      filter: "studio_id=eq." + studioId
    }, onRefresh)
    .subscribe(statusHandler());

  return [studentChannel, ledgerChannel];
}
