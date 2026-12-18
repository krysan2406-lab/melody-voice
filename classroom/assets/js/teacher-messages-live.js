import { readPages } from "./core/query-pages.js";
import { bindRefreshLifecycle } from "./core/refresh-lifecycle.js?v=20261218-realtime1";
import { supabase } from "./core/supabase-client.js";
import { createRealtimeStatusHandler } from "./core/realtime-status.js";

const $ = (id) => document.getElementById(id);
const state = {
  userId: null,
  studioId: null,
  students: [],
  messages: [],
  selectedStudentId: null,
  channel: null,
  loading: false,
  pendingRefresh: false,
  sending: false
};

const locale = () => ({ uk: "uk-UA", ru: "ru-RU", no: "nb-NO" }[document.documentElement.lang] || "nb-NO");
const nameOf = (student) => student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";
const timeOf = (value) => value ? new Intl.DateTimeFormat(locale(), {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
}).format(new Date(value)) : "";
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);

function setStatus(message, isError = false) {
  const node = $("teacherMessageFeedback");
  if (!node) return;
  node.textContent = message;
  node.dataset.error = isError ? "true" : "false";
}

function setSyncStatus(message, connected = false) {
  const node = $("teacherMessageSyncStatus");
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("is-connected", connected);
}

function unreadCount() {
  const activeIds = new Set(state.students.map(s => s.id));
  return state.messages.filter((message) =>
    activeIds.has(message.student_profile_id) && message.sender_user_id !== state.userId && !message.read_at
  ).length;
}

function updateBadges() {
  const count = String(unreadCount());
  if ($("teacherUnreadCount")) $("teacherUnreadCount").textContent = count;
  document.querySelectorAll("#teacherMessageNavCount").forEach((node) => {
    node.textContent = count;
    node.dataset.countReady = "true";
  });
}

function messagesFor(studentId) {
  return state.messages.filter((message) => message.student_profile_id === studentId);
}

function lastMessage(studentId) {
  return messagesFor(studentId).at(-1) || null;
}

function renderThreads() {
  const host = $("teacherThreadList");
  if (!host) return;
  const query = $("teacherMessageSearch")?.value.trim().toLocaleLowerCase(locale()) || "";
  const students = [...state.students].sort((a, b) => {
    const aTime = lastMessage(a.id)?.created_at || "";
    const bTime = lastMessage(b.id)?.created_at || "";
    return bTime.localeCompare(aTime) || nameOf(a).localeCompare(nameOf(b), locale());
  });

  host.replaceChildren();
  const visible = students.filter((student) =>
    (nameOf(student) + " " + (student.email || "")).toLocaleLowerCase(locale()).includes(query)
  );

  if (!visible.length) {
    const empty = document.createElement("p");
    empty.className = "messages-empty-list";
    empty.textContent = query ? "Ingen elever funnet." : "Ingen aktive elever i studioet ennå.";
    host.append(empty);
  }

  for (const student of visible) {
    const messages = messagesFor(student.id);
    const last = messages.at(-1);
    const unread = messages.filter((message) => message.sender_user_id !== state.userId && !message.read_at).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "messages-thread" + (student.id === state.selectedStudentId ? " is-selected" : "");
    button.dataset.studentId = student.id;

    const avatar = document.createElement("span");
    avatar.className = "messages-person-avatar";
    avatar.textContent = nameOf(student).slice(0, 1).toLocaleUpperCase(locale());

    const copy = document.createElement("span");
    copy.className = "messages-thread-copy";
    const title = document.createElement("strong");
    title.textContent = nameOf(student);
    const preview = document.createElement("small");
    preview.textContent = last
      ? (last.sender_user_id === state.userId ? "Du: " : "") + last.body
      : "Start en samtale";
    copy.append(title, preview);

    const meta = document.createElement("span");
    meta.className = "messages-thread-meta";
    const time = document.createElement("time");
    time.textContent = last ? timeOf(last.created_at) : "";
    meta.append(time);
    if (unread) {
      const badge = document.createElement("i");
      badge.textContent = String(unread);
      meta.append(badge);
    }
    button.append(avatar, copy, meta);
    host.append(button);
  }
  updateBadges();
}

function renderConversation() {
  const student = state.students.find((item) => item.id === state.selectedStudentId);
  const empty = $("teacherChatEmpty");
  const active = $("teacherChatActive");
  if (!student) {
    empty.hidden = false;
    active.hidden = true;
    return;
  }

  empty.hidden = true;
  active.hidden = false;
  $("teacherChatName").textContent = nameOf(student);
  $("teacherChatAvatar").textContent = nameOf(student).slice(0, 1).toLocaleUpperCase(locale());
  $("teacherChatMeta").textContent = student.email || "Elev · privat samtale";

  const feed = $("teacherChatFeed");
  feed.replaceChildren();
  const rows = messagesFor(student.id);
  if (!rows.length) {
    const blank = document.createElement("p");
    blank.className = "messages-empty-list";
    blank.textContent = "Ingen meldinger ennå. Skriv en melding for å starte samtalen.";
    feed.append(blank);
  }

  for (const message of rows) {
    const outgoing = message.sender_user_id === state.userId;
    const wrap = document.createElement("article");
    wrap.className = "message-bubble-wrap " + (outgoing ? "is-outgoing" : "is-incoming");
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.setAttribute("translate", "no");
    bubble.textContent = message.body;
    const meta = document.createElement("time");
    meta.textContent = timeOf(message.created_at) + (outgoing && message.read_at ? " · Lest" : "");
    wrap.append(bubble, meta);
    feed.append(wrap);
  }
  feed.scrollTop = feed.scrollHeight;
}

async function markSelectedMessagesRead() {
  if (!state.selectedStudentId) return;
  const ids = messagesFor(state.selectedStudentId)
    .filter((message) => message.sender_user_id !== state.userId && !message.read_at)
    .map((message) => message.id);
  if (!ids.length) return;

  const now = new Date().toISOString();
  const selected = new Set();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await supabase
      .from("classroom_messages")
      .update({ read_at: now })
      .in("id", ids.slice(offset, offset + 100))
      .is("read_at", null)
      .select("id");
    if (error) {
      console.error("Could not mark teacher messages as read", { message: error.message });
      break;
    }
    for (const row of data || []) selected.add(row.id);
  }
  state.messages = state.messages.map((message) =>
    selected.has(message.id) ? { ...message, read_at: now } : message
  );
  renderThreads();
  renderConversation();
}

async function loadMessages({ markRead = true } = {}) {
  if (!state.studioId) return;
  if (state.loading) { state.pendingRefresh = true; return; }
  state.loading = true;
  try {
    do {
      state.pendingRefresh = false;
      const data = await readPages(() => supabase
        .from("classroom_messages")
        .select("id, studio_id, student_profile_id, sender_user_id, body, created_at, read_at")
        .eq("studio_id", state.studioId)
        .order("created_at", { ascending: true }).order("id"));
      state.messages = data || [];
      renderThreads();
      renderConversation();
      if (markRead) await markSelectedMessagesRead();
    } while (state.pendingRefresh);
  } finally {
    state.loading = false;
  }
}

async function loadContext() {
  const { data: { session }, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!session?.user) {
    location.replace("./account.html");
    return false;
  }
  state.userId = session.user.id;

  const { data: staff, error: staffError } = await supabase
    .from("studio_members")
    .select("studio_id, role")
    .eq("user_id", state.userId)
    .eq("status", "active")
    .in("role", ["owner", "teacher"]);
  if (staffError) throw staffError;
  if (!staff?.length) {
    location.replace("./account.html");
    return false;
  }
  state.studioId = staff[0].studio_id;

  const { data: members, error: membersError } = await supabase
    .from("studio_members")
    .select("id")
    .eq("studio_id", state.studioId)
    .eq("role", "student")
    .eq("status", "active");
  if (membersError) throw membersError;

  const memberIds = (members || []).map((member) => member.id);
  if (memberIds.length) {
    const { data: students, error: studentsError } = await supabase
      .from("student_profiles")
      .select("id, studio_member_id, preferred_name, email")
      .eq("studio_id", state.studioId)
      .in("studio_member_id", memberIds)
      .order("preferred_name", { ascending: true });
    if (studentsError) throw studentsError;
    state.students = students || [];
  } else {
    state.students = [];
  }
  const requested = new URLSearchParams(location.search).get("student");
  state.selectedStudentId = state.students.some((student) => student.id === requested)
    ? requested
    : state.students[0]?.id || null;
  return true;
}

async function sendMessage(event) {
  event.preventDefault();
  if (state.sending || !state.selectedStudentId) return;
  const body = $("teacherMessageInput").value.trim();
  if (!body) return;
  state.sending = true;
  const button = $("teacherMessageForm").querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  setStatus("Sender melding…");
  try {
    const { error } = await supabase.from("classroom_messages").insert({
      studio_id: state.studioId,
      student_profile_id: state.selectedStudentId,
      sender_user_id: state.userId,
      body
    });
    if (error) throw error;
    $("teacherMessageInput").value = "";
    setStatus("Meldingen er sendt.");
    await loadMessages({ markRead: false });
    await markSelectedMessagesRead();
  } catch (error) {
    console.error("Could not send teacher message", { message: error?.message || "Unknown error" });
    setStatus("Meldingen kunne ikke sendes. Kontroller tilkoblingen og prøv igjen.", true);
  } finally {
    state.sending = false;
    if (button) button.disabled = false;
    $("teacherMessageInput").focus();
  }
}

function subscribeToMessages() {
  if (state.channel) return;
  state.channel = supabase
    .channel("teacher-classroom-messages:" + state.studioId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_messages",
      filter: "studio_id=eq." + state.studioId
    }, () => {
      loadMessages({ markRead: true }).catch((error) => {
        console.error("Teacher message sync failed", { message: error?.message || "Unknown error" });
      });
    })
    .subscribe(createRealtimeStatusHandler({
      onConnected: () => {
        setSyncStatus("Synkronisert", true);
        loadMessages().catch(error => console.warn("Message reconnect refresh failed", { message: error?.message }));
      },
      onDisconnected: ({ status }) => {
        setSyncStatus(typeof navigator !== "undefined" && navigator.onLine === false
          ? "Ingen internettforbindelse" : "Tilkoblingen ble avbrutt · prøver igjen");
        console.warn("Teacher messages realtime channel interrupted", { status });
      }
    }));
}

function bind() {
  $("teacherThreadList").addEventListener("click", (event) => {
    const button = event.target.closest("[data-student-id]");
    if (!button) return;
    state.selectedStudentId = button.dataset.studentId;
    const url = new URL(location.href);
    url.searchParams.set("student", state.selectedStudentId);
    history.replaceState({}, "", url);
    renderThreads();
    renderConversation();
    markSelectedMessagesRead().catch((error) => {
      console.error("Could not update message read state", { message: error?.message || "Unknown error" });
    });
    $("teacherMessageInput").focus();
  });
  $("teacherMessageSearch").addEventListener("input", renderThreads);
  $("teacherMessageForm").addEventListener("submit", sendMessage);
  const side = $("teacherSidebar");
  const menu = $("teacherMobileMenu");
  menu?.addEventListener("click", () => {
    const open = side.classList.toggle("is-open");
    menu.setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll("[data-teacher-nav]").forEach((link) => link.addEventListener("click", () => {
    side.classList.remove("is-open");
    menu?.setAttribute("aria-expanded", "false");
  }));
}

async function init() {
  try {
    setSyncStatus("Kobler til Supabase…");
    const ready = await loadContext();
    if (!ready) return;
    bind();
    await loadMessages();
    subscribeToMessages();
    bindRefreshLifecycle(supabase, state.channel, loadMessages, {
      onOffline: () => setSyncStatus("Ingen internettforbindelse"),
      onOnline: () => setSyncStatus("Gjenoppretter tilkoblingen …")
    });
  } catch (error) {
    console.error("Teacher messages initialization failed", { message: error?.message || "Unknown error" });
    setSyncStatus("Kunne ikke koble til");
    const feed = $("teacherChatFeed");
    if (feed) feed.textContent = "Meldinger kunne ikke lastes fra Supabase. Oppdater siden og prøv igjen.";
    $("teacherChatEmpty").hidden = true;
    $("teacherChatActive").hidden = false;
  }
}

init();
