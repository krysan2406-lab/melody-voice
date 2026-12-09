import { supabase } from "./core/supabase-client.js?v=20261209-2";

const nodes = () => document.querySelectorAll("#teacherMessageNavCount");
let channel = null;
let currentUserId = null;
let studioId = null;
let loading = false;
let pending = false;

function renderCount(value) {
  nodes().forEach((node) => {
    node.textContent = String(value).padStart(2, "0");
    node.dataset.countReady = "true";
  });
}

async function renderDashboardPreview() {
  const host = document.getElementById("teacherUnreadMessages");
  if (!host) return;

  const { data: unread, error } = await supabase
    .from("classroom_messages")
    .select("id, student_profile_id, body, created_at")
    .eq("studio_id", studioId)
    .neq("sender_user_id", currentUserId)
    .is("read_at", null)
    .order("created_at", { ascending: false })
    .limit(3);
  if (error) throw error;

  host.replaceChildren();
  if (!unread?.length) {
    const empty = document.createElement("div");
    empty.className = "teacher-live-empty teacher-live-empty-compact";
    const mark = document.createElement("span");
    mark.className = "teacher-live-empty-mark";
    mark.textContent = "✉";
    const title = document.createElement("strong");
    title.textContent = "Ingen uleste meldinger";
    const copy = document.createElement("p");
    copy.textContent = "Nye meldinger fra elevene dine vises her.";
    empty.append(mark, title, copy);
    host.append(empty);
    return;
  }

  const studentIds = [...new Set(unread.map((message) => message.student_profile_id))];
  const { data: profiles, error: profileError } = await supabase
    .from("student_profiles")
    .select("id, preferred_name, email")
    .eq("studio_id", studioId)
    .in("id", studentIds);
  if (profileError) throw profileError;
  const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));

  for (const message of unread) {
    const student = profileMap.get(message.student_profile_id);
    const name = student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";
    const row = document.createElement("a");
    row.className = "teacher-inbox-row";
    row.href = "./teacher-messages.html?student=" + encodeURIComponent(message.student_profile_id);

    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.textContent = name.slice(0, 1).toLocaleUpperCase("no");

    const copy = document.createElement("span");
    copy.className = "teacher-inbox-copy";
    const title = document.createElement("strong");
    title.textContent = name;
    const body = document.createElement("small");
    body.textContent = message.body;
    copy.append(title, body);

    const time = document.createElement("time");
    time.textContent = new Intl.DateTimeFormat("nb-NO", {
      hour: "2-digit", minute: "2-digit"
    }).format(new Date(message.created_at));

    row.append(avatar, copy, time);
    host.append(row);
  }
}

async function refreshCount() {
  if (!studioId || !currentUserId) return;
  if (loading) {
    pending = true;
    return;
  }
  loading = true;
  try {
    do {
      pending = false;
      const { count, error } = await supabase
        .from("classroom_messages")
        .select("id", { count: "exact", head: true })
        .eq("studio_id", studioId)
        .neq("sender_user_id", currentUserId)
        .is("read_at", null);
      if (error) throw error;
      renderCount(count || 0);
      const dashboardCount = document.getElementById("teacherInboxUnreadCount");
      if (dashboardCount) dashboardCount.textContent = String(count || 0);
      await renderDashboardPreview();
    } while (pending);
  } catch (error) {
    console.error("Could not refresh teacher unread message count", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
  } finally {
    loading = false;
  }
}

async function init() {
  const { data: { session }, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!session?.user) return;
  currentUserId = session.user.id;

  const { data, error } = await supabase
    .from("studio_members")
    .select("studio_id")
    .eq("user_id", currentUserId)
    .eq("status", "active")
    .in("role", ["owner", "teacher"]);
  if (error) throw error;
  if (!data?.length) return;
  studioId = data[0].studio_id;

  await refreshCount();
  channel = supabase
    .channel("teacher-unread-message-count:" + studioId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_messages",
      filter: "studio_id=eq." + studioId
    }, refreshCount)
    .subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Teacher unread message count realtime connection interrupted");
      }
    });

  window.addEventListener("focus", refreshCount);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshCount();
  });
}

init().catch((error) => {
  console.error("Teacher unread message count initialization failed", {
    message: error?.message || "Unknown error",
    code: error?.code || null
  });
});
