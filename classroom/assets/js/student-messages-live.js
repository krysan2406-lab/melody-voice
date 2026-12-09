import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const state = {
  userId: null,
  studioId: null,
  studentId: null,
  studentName: "Elev",
  studentEmail: "",
  studioName: "Melody Voice",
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
  const count = String(unreadCount()).padStart(2, "0");
  const badge = $("studentMessageNavCount");
  if (badge) {
    badge.textContent = count;
    badge.dataset.countReady = "true";
  }
}

function renderIdentity() {
  const initial = state.studentName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "E";
  document.querySelectorAll(".sidebar-user-copy strong, .top-profile-copy strong, .dropdown-user strong")
    .forEach((node) => { node.textContent = state.studentName; });
  document.querySelectorAll(".sidebar-user-copy span").forEach((node) => { node.textContent = "Elev · " + state.studioName; });
  document.querySelectorAll(".avatar").forEach((node) => { node.textContent = initial; });
  const studio = document.querySelector(".student-studio-name");
  if (studio) studio.textContent = state.studioName;
  const email = document.querySelector(".dropdown-user small");
  if (email) email.textContent = state.studentEmail || "Elevkonto";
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
  const { error } = await supabase
    .from("classroom_messages")
    .update({ read_at: new Date().toISOString() })
    .in("id", ids);
  if (error) {
    console.error("Could not mark student messages as read", { message: error.message });
    return;
  }
  const now = new Date().toISOString();
  const selected = new Set(ids);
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
      const { data, error } = await supabase
        .from("classroom_messages")
        .select("id, studio_id, student_profile_id, sender_user_id, body, created_at, read_at")
        .eq("studio_id", state.studioId)
        .eq("student_profile_id", state.studentId)
        .order("created_at", { ascending: true })
        .limit(1000);
      if (error) throw error;
      state.messages = data || [];
      renderConversation();
      if (markRead) await markTeacherMessagesRead();
    } while (state.pendingRefresh);
  } finally {
    state.loading = false;
  }
}

async function loadContext() {
  const { data: { session }, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!session?.user) {
    location.replace("./login.html");
    return false;
  }
  state.userId = session.user.id;

  const { data: membership, error: membershipError } = await supabase
    .from("studio_members")
    .select("id, studio_id")
    .eq("user_id", state.userId)
    .eq("role", "student")
    .eq("status", "active")
    .maybeSingle();
  if (membershipError) throw membershipError;
  if (!membership) {
    location.replace("./login.html");
    return false;
  }
  state.studioId = membership.studio_id;

  const [{ data: profile, error: profileError }, { data: studio, error: studioError }] = await Promise.all([
    supabase.from("student_profiles")
      .select("id, preferred_name, email, studio_id")
      .eq("studio_member_id", membership.id)
      .eq("studio_id", membership.studio_id)
      .maybeSingle(),
    supabase.from("studios").select("name").eq("id", membership.studio_id).maybeSingle()
  ]);
  if (profileError) throw profileError;
  if (studioError) throw studioError;
  if (!profile) throw new Error("Elevprofilen er ikke koblet til kontoen.");
  state.studentId = profile.id;
  state.studentName = profile.preferred_name?.trim() || session.user.email?.split("@")[0] || "Elev";
  state.studentEmail = profile.email?.trim() || session.user.email || "";
  state.studioName = studio?.name?.trim() || "Melody Voice";
  renderIdentity();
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
    .subscribe((status) => {
      if (status === "SUBSCRIBED") setSyncStatus("Synkronisert", true);
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setSyncStatus("Tilkoblingen ble avbrutt");
      }
    });
}

async function init() {
  try {
    setSyncStatus("Kobler til Supabase…");
    const ready = await loadContext();
    if (!ready) return;
    $("studentMessageForm").addEventListener("submit", sendMessage);
    await loadMessages();
    subscribeToMessages();

    const menu = $("mobileMenu");
    const sidebar = $("sidebar");
    menu?.addEventListener("click", () => {
      const open = sidebar.classList.toggle("is-open");
      menu.setAttribute("aria-expanded", String(open));
    });

    window.addEventListener("focus", () => loadMessages().catch((error) => {
      console.error("Student message refresh failed", { message: error?.message || "Unknown error" });
    }));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        loadMessages().catch((error) => console.error("Student message refresh failed", { message: error?.message || "Unknown error" }));
      }
    });
  } catch (error) {
    console.error("Student messages initialization failed", { message: error?.message || "Unknown error" });
    setSyncStatus("Kunne ikke koble til");
    $("studentMessageFeed").textContent = "Meldingene kunne ikke lastes. Oppdater siden og prøv igjen.";
  }
}

init();
