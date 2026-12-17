import { readPages } from "./core/query-pages.js";
import { bindRefreshLifecycle } from "./core/refresh-lifecycle.js";
import { supabase } from "./core/supabase-client.js";

const nodes = () => document.querySelectorAll("#teacherMessageNavCount");
let currentUserId = null;
let studioId = null;
let loading = false;
let pending = false;

function renderCount(value) {
  nodes().forEach((node) => {
    node.textContent = String(value);
    node.dataset.countReady = "true";
  });
}

function renderEmpty(host) {
  host.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "teacher-live-empty teacher-live-empty-compact";
  const mark = document.createElement("span");
  mark.className = "teacher-live-empty-mark";
  mark.textContent = "✉";
  const title = document.createElement("strong");
  title.textContent = "Ingen uleste meldinger";
  const copy = document.createElement("p");
  copy.textContent = "Når en elev skriver, vises navnet her.";
  empty.append(mark, title, copy);
  host.append(empty);
}

async function renderDashboardPreview(activeIds, unread) {
  const host = document.getElementById("teacherUnreadMessages");
  if (!host || !studioId || !currentUserId) return;

  // Metadata only; archived conversations do not appear in the active inbox.

  const grouped = new Map();
  for (const message of unread || []) {
    if (!activeIds.has(message.student_profile_id)) continue;
    const current = grouped.get(message.student_profile_id);
    if (current) current.unread += 1;
    else grouped.set(message.student_profile_id, {
      studentId: message.student_profile_id,
      createdAt: message.created_at,
      unread: 1
    });
  }

  const rows = [...grouped.values()].slice(0, 4);
  if (!rows.length) {
    renderEmpty(host);
    return;
  }

  const studentIds = rows.map((row) => row.studentId);
  const { data: profiles, error: profileError } = await supabase
    .from("student_profiles")
    .select("id, preferred_name, email")
    .eq("studio_id", studioId)
    .in("id", studentIds);
  if (profileError) throw profileError;
  const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));

  host.replaceChildren();
  for (const item of rows) {
    const student = profileMap.get(item.studentId);
    const name = student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";
    const row = document.createElement("a");
    row.className = "teacher-inbox-row";
    row.href = "./teacher-messages.html?student=" + encodeURIComponent(item.studentId);
    row.setAttribute("aria-label", "Åpne samtalen med " + name);

    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.textContent = name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
      .map((part) => part[0]).join("").toLocaleUpperCase("no");

    const copy = document.createElement("span");
    copy.className = "teacher-inbox-copy";
    const title = document.createElement("strong");
    title.textContent = name;
    const meta = document.createElement("small");
    meta.textContent = item.unread === 1 ? "Ny melding" : item.unread + " uleste meldinger";
    copy.append(title, meta);

    const time = document.createElement("time");
    time.dateTime = item.createdAt;
    time.textContent = new Intl.DateTimeFormat(window.classroomLocale?.() || "nb-NO", {
      hour: "2-digit", minute: "2-digit"
    }).format(new Date(item.createdAt));

    const marker = document.createElement("i");
    marker.className = "teacher-inbox-unread-dot";
    marker.setAttribute("aria-hidden", "true");

    row.append(avatar, copy, time, marker);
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
      const [members, profiles, unread] = await Promise.all([
        readPages(() => supabase.from("studio_members").select("id").eq("studio_id",studioId).eq("role","student").eq("status","active").order("id")),
        readPages(() => supabase.from("student_profiles").select("id,studio_member_id").eq("studio_id",studioId).order("id")),
        readPages(() => supabase.from("classroom_messages").select("id,student_profile_id,created_at,read_at").eq("studio_id",studioId).neq("sender_user_id",currentUserId).is("read_at",null).order("created_at",{ascending:false}).order("id"))
      ]);
      const memberIds=new Set(members.map(m=>m.id));
      const activeIds=new Set(profiles.filter(p=>memberIds.has(p.studio_member_id)).map(p=>p.id));
      const count=unread.filter(m=>activeIds.has(m.student_profile_id)).length;
      renderCount(count);
      const dashboardCount=document.getElementById("teacherInboxUnreadCount");
      if(dashboardCount)dashboardCount.textContent=String(count);
      await renderDashboardPreview(activeIds,unread);
    } while (pending);
  } catch (error) {
    console.error("Could not refresh teacher unread message count", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    // Keep the last successfully rendered preview on transient network errors.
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
  const channel = supabase
    .channel("teacher-unread-message-count:" + studioId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_messages",
      filter: "studio_id=eq." + studioId
    }, () => refreshCount().catch(error => console.warn("Message count refresh failed", { message: error?.message })))
    .subscribe((status) => {
      if (status === "SUBSCRIBED") refreshCount().catch(error => console.warn("Message count refresh failed", { message: error?.message }));
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Teacher unread message count realtime connection interrupted");
      }
    });

  bindRefreshLifecycle(supabase, channel, refreshCount);
}

init().catch((error) => {
  console.error("Teacher unread message count initialization failed", {
    message: error?.message || "Unknown error",
    code: error?.code || null
  });
});
