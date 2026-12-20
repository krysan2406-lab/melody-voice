import { readPages } from "./core/query-pages.js";
import { bindRefreshLifecycle } from "./core/refresh-lifecycle.js?v=20261218-realtime1";
import { supabase } from "./core/supabase-client.js";
import { createRealtimeStatusHandler } from "./core/realtime-status.js";
import { getStudentContext } from "./student-auth-context.js?v=20261218-membership1";

const $ = (id) => document.getElementById(id);
const state = {
  userId: null,
  studioId: null,
  studentId: null,
  messages: [],
  channel: null,
  loading: false,
  pendingRefresh: false,
  sending: false
};

const locale = () => ({ uk: "uk-UA", ru: "ru-RU", no: "nb-NO" }[document.documentElement.lang] || "nb-NO");
const timeOf = (value) => value ? new Intl.DateTimeFormat(locale(), {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
}).format(new Date(value)) : "";

function setStatus(message, isError = false) {
  const node = $("studentMessageFeedback");
  if (!node) return;
  node.textContent = message;
  node.dataset.error = isError ? "true" : "false";
}

function setSyncStatus(message, connected = false) {
  const node = $("studentMessageSyncStatus");
  if (!node) return;
  node.textContent = message;
  node.classList.toggle("is-connected", connected);
}

function unreadCount() {
  return state.messages.filter((message) =>
    message.sender_user_id !== state.userId && !message.read_at
  ).length;
}

function updateBadges() {
  const count = String(unreadCount());
  const badge = $("studentMessageNavCount");
  if (badge) {
    badge.textContent = count;
    badge.dataset.countReady = "true";
  }
}



function setTeacherAvatarFallback(node) {
  if (!node) return;
  node.replaceChildren(document.createTextNode("L"));
  node.dataset.avatarState = "fallback";
}

async function loadTeacherAvatar() {
  const nodes = [...document.querySelectorAll(".student-messages-workspace .teacher-avatar")];
  if (!nodes.length || !state.studioId) return;

  try {
    // This RPC verifies the active student membership and exposes only the
    // teacher avatar path for this exact studio. Students cannot read profiles directly.
    const { data: avatarPath, error } = await supabase.rpc(
      "get_student_teacher_avatar_path",
      { p_studio_id: state.studioId }
    );
    if (error) throw error;

    const path = typeof avatarPath === "string" ? avatarPath.trim() : "";
    if (!path) {
      nodes.forEach(setTeacherAvatarFallback);
      return;
    }

    const publicUrl = supabase.storage.from("teacher-avatars").getPublicUrl(path).data?.publicUrl;
    if (!publicUrl) {
      nodes.forEach(setTeacherAvatarFallback);
      return;
    }

    nodes.forEach(node => {
      node.replaceChildren();
      node.dataset.avatarState = "loading";
      const image = document.createElement("img");
      image.src = publicUrl;
      image.alt = "";
      image.decoding = "async";
      image.loading = "eager";
      image.referrerPolicy = "no-referrer";
      image.addEventListener("load", () => {
        node.dataset.avatarState = "loaded";
      }, { once: true });
      image.addEventListener("error", () => {
        setTeacherAvatarFallback(node);
      }, { once: true });
      node.append(image);
    });
  } catch (error) {
    nodes.forEach(setTeacherAvatarFallback);
    console.warn("Could not load the teacher profile photo for student messages", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
  }
}


function renderConversation() {
  const feed = $("studentMessageFeed");
  feed.replaceChildren();
  if (!state.messages.length) {
    const empty = document.createElement("p");
    empty.className = "messages-empty-list";
    empty.textContent = "Ingen meldinger ennå. Skriv til læreren din for å starte samtalen.";
    feed.append(empty);
  }
  for (const message of state.messages) {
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
  updateBadges();
}

async function markTeacherMessagesRead() {
  const ids = state.messages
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
      console.error("Could not mark student messages as read", { message: error.message });
      break;
    }
    for (const row of data || []) selected.add(row.id);
  }
  state.messages = state.messages.map((message) =>
    selected.has(message.id) ? { ...message, read_at: now } : message
  );
  renderConversation();
}

async function loadMessages({ markRead = true } = {}) {
  if (!state.studentId) return;
  if (state.loading) { state.pendingRefresh = true; return; }
  state.loading = true;
  try {
    do {
      state.pendingRefresh = false;
      const data = await readPages(() => supabase
        .from("classroom_messages")
        .select("id, studio_id, student_profile_id, sender_user_id, body, created_at, read_at")
        .eq("studio_id", state.studioId)
        .eq("student_profile_id", state.studentId)
        .order("created_at", { ascending: true }).order("id"));
      state.messages = data || [];
      renderConversation();
      if (markRead) await markTeacherMessagesRead();
    } while (state.pendingRefresh);
  } finally {
    state.loading = false;
  }
}

async function loadContext() {
  const context = await getStudentContext();
  if (!context) return false;

  state.userId = context.userId;
  state.studioId = context.studioId;
  state.studentId = context.studentId;
  return true;
}

async function sendMessage(event) {
  event.preventDefault();
  if (state.sending || !state.studentId) return;
  const body = $("studentMessageInput").value.trim();
  if (!body) return;
  state.sending = true;
  const button = $("studentMessageForm").querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  setStatus("Sender melding…");
  try {
    const { error } = await supabase.from("classroom_messages").insert({
      studio_id: state.studioId,
      student_profile_id: state.studentId,
      sender_user_id: state.userId,
      body
    });
    if (error) throw error;
    $("studentMessageInput").value = "";
    setStatus("Meldingen er sendt.");
    await loadMessages({ markRead: false });
  } catch (error) {
    console.error("Could not send student message", { message: error?.message || "Unknown error" });
    setStatus("Meldingen kunne ikke sendes. Kontroller tilkoblingen og prøv igjen.", true);
  } finally {
    state.sending = false;
    if (button) button.disabled = false;
    $("studentMessageInput").focus();
  }
}

function subscribeToMessages() {
  if (state.channel) return;
  state.channel = supabase
    .channel("student-classroom-messages:" + state.studentId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_messages",
      filter: "student_profile_id=eq." + state.studentId
    }, () => {
      loadMessages({ markRead: true }).catch((error) => {
        console.error("Student message sync failed", { message: error?.message || "Unknown error" });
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
        console.warn("Student messages realtime channel interrupted", { status });
      }
    }));
}

async function init() {
  try {
    setSyncStatus("Kobler til Supabase…");
    const ready = await loadContext();
    if (!ready) return;
    $("studentMessageForm").addEventListener("submit", sendMessage);
    await loadTeacherAvatar();
    await loadMessages();
    subscribeToMessages();

    const menu = $("mobileMenu");
    const sidebar = $("sidebar");
    menu?.addEventListener("click", () => {
      const open = sidebar.classList.toggle("is-open");
      menu.setAttribute("aria-expanded", String(open));
    });

    bindRefreshLifecycle(supabase, state.channel, loadMessages, {
      onOffline: () => setSyncStatus("Ingen internettforbindelse"),
      onOnline: () => setSyncStatus("Gjenoppretter tilkoblingen …")
    });
  } catch (error) {
    console.error("Student messages initialization failed", { message: error?.message || "Unknown error" });
    setSyncStatus("Kunne ikke koble til");
    $("studentMessageFeed").textContent = "Meldingene kunne ikke lastes. Oppdater siden og prøv igjen.";
  }
}

init();
