import { bindRefreshLifecycle } from "./core/refresh-lifecycle.js";
import { setStudentMetric, markStudentMetricError } from "./student-dashboard-metrics.js?v=20261216-roll1";
import { supabase } from "./core/supabase-client.js";
import { getStudentContext } from "./student-auth-context.js?v=20261218-bodyemailfix1";

const nodes = () => document.querySelectorAll("#studentMessageNavCount");
let userId = null;
let studioId = null;
let studentProfileId = null;
let loading = false;
let pending = false;

function renderCount(value) {
  nodes().forEach((node) => {
    node.textContent = String(value);
    node.dataset.countReady = "true";
  });
}

function createEmptyPreview(host) {
  host.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "student-empty-state student-message-empty";
  const icon = document.createElement("span");
  icon.className = "student-empty-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "✉";
  const title = document.createElement("strong");
  title.textContent = "Ingen nye meldinger";
  const copy = document.createElement("p");
  copy.textContent = "Når læreren sender en melding, vises navnet her.";
  empty.append(icon, title, copy);
  host.append(empty);
}

function updateDashboardPreview(host, message, unreadCount) {
  if (!host) return;
  if (!message) {
    createEmptyPreview(host);
    return;
  }

  host.replaceChildren();
  const unread = Number(unreadCount) > 0;
  const row = document.createElement("a");
  row.className = "student-message-preview-row";
  row.href = "./student-messages.html";
  row.setAttribute("aria-label", "Åpne samtalen med " + message.senderName);

  const avatar = document.createElement("span");
  avatar.className = "student-message-preview-avatar";
  avatar.textContent = message.senderName.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]).join("").toLocaleUpperCase("no");

  const copy = document.createElement("span");
  copy.className = "student-message-preview-copy";
  const title = document.createElement("strong");
  title.textContent = message.senderName;
  const meta = document.createElement("small");
  meta.textContent = unread ? "Ny melding fra læreren" : "Siste melding fra læreren";
  copy.append(title, meta);

  const trailing = document.createElement("span");
  trailing.className = "student-message-preview-meta";
  if (unread) {
    const badge = document.createElement("i");
    badge.textContent = "NY";
    trailing.append(badge);
  }
  const time = document.createElement("time");
  time.dateTime = message.created_at;
  time.textContent = new Intl.DateTimeFormat(window.classroomLocale?.() || "nb-NO", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
  }).format(new Date(message.created_at));
  trailing.append(time);

  row.append(avatar, copy, trailing);
  host.append(row);
}

async function refreshTotalMessageMetric() {
  const id = "studentTotalMessageCount";
  if (!document.getElementById(id)) return;
  try {
    const { count, error } = await supabase.from("classroom_messages")
      .select("id", { count: "exact", head: true })
      .eq("studio_id", studioId)
      .eq("student_profile_id", studentProfileId);
    if (error) throw error;
    setStudentMetric(id, count);
  } catch (error) {
    markStudentMetricError(id);
    console.warn("Student total message metric refresh failed", { message: error?.message });
  }
}

async function refreshCount() {
  if (!userId || !studioId || !studentProfileId) return;
  if (loading) {
    pending = true;
    return;
  }
  loading = true;
  try {
    do {
      pending = false;
      const [{ count, error }] = await Promise.all([
        supabase.from("classroom_messages")
          .select("id", { count: "exact", head: true })
          .eq("studio_id", studioId)
          .eq("student_profile_id", studentProfileId)
          .neq("sender_user_id", userId)
          .is("read_at", null),
        refreshTotalMessageMetric()
      ]);
      if (error) throw error;
      renderCount(count || 0);

      const host = document.getElementById("studentMessagePreviewList");
      if (!host) continue;
      const { data: latest, error: latestError } = await supabase
        .from("classroom_messages")
        .select("sender_user_id, created_at")
        .eq("studio_id", studioId)
        .eq("student_profile_id", studentProfileId)
        .neq("sender_user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestError) throw latestError;
      if (!latest) {
        updateDashboardPreview(host, null, count || 0);
        continue;
      }

      const { data: senderName, error: senderError } = await supabase.rpc(
        "get_classroom_message_teacher_name",
        {
          p_student_profile_id: studentProfileId,
          p_sender_user_id: latest.sender_user_id
        }
      );
      if (senderError) throw senderError;
      updateDashboardPreview(host, {
        senderName: senderName || "Læreren din",
        created_at: latest.created_at
      }, count || 0);
    } while (pending);
  } finally {
    loading = false;
  }
}

async function init() {
  const context = await getStudentContext();
  if (!context) return;

  userId = context.userId;
  studioId = context.studioId;
  studentProfileId = context.studentId;

  await refreshCount().catch(error => console.warn("Initial student message count refresh failed", { message: error?.message }));
  const channel = supabase
    .channel("student-unread-message-count:" + studentProfileId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_messages",
      filter: "student_profile_id=eq." + studentProfileId
    }, () => refreshCount().catch(error => console.warn("Message count refresh failed", { message: error?.message })))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") refreshCount().catch(error => console.warn("Message count refresh failed", { message: error?.message }));
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Student unread message count realtime connection interrupted");
      }
    });

  bindRefreshLifecycle(supabase, channel, refreshCount);
}

init().catch((error) => {
  console.error("Student unread message count initialization failed", {
    message: error?.message || "Unknown error",
    code: error?.code || null
  });
});
