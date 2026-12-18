import { bindRefreshLifecycle } from "./core/refresh-lifecycle.js?v=20261218-realtime1";
import { createRealtimeStatusHandler } from "./core/realtime-status.js";
import { supabase } from "./core/supabase-client.js";
import { getStudentContext } from "./student-auth-context.js?v=20261218-membership1";

const $ = (id) => document.getElementById(id);
const state = { context: null, channel: null, loading: false, pending: false };

function dateLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(window.classroomLocale?.() || "nb-NO", {
    weekday: "short", day: "numeric", month: "short",
    hour: "2-digit", minute: "2-digit", timeZone: state.context?.timezone || "Europe/Oslo"
  }).format(date);
}

function render(rows) {
  const panel = $("studentNotificationsPanel");
  const list = $("studentNotificationList");
  const count = $("studentNotificationCount");
  if (!panel || !list) return;

  list.replaceChildren();
  if (!rows.length) {
    panel.hidden = true;
    return;
  }

  const unread = rows.filter((row) => !row.read_at).length;
  if (count) count.textContent = String(unread);
  panel.hidden = false;

  for (const item of rows) {
    const cancelled = item.notification_type === "lesson_cancelled";
    const card = document.createElement("article");
    card.className = "student-notification-card" +
      (cancelled ? " is-cancelled" : " is-rescheduled") +
      (item.read_at ? " is-read" : " is-unread");

    const icon = document.createElement("span");
    icon.className = "student-notification-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = cancelled ? "×" : "↗";

    const copy = document.createElement("div");
    copy.className = "student-notification-copy";

    const heading = document.createElement("div");
    heading.className = "student-notification-heading";
    const title = document.createElement("strong");
    title.textContent = cancelled ? "Undervisningstimen er avlyst" : "Undervisningstimen er flyttet";
    const stateLabel = document.createElement("span");
    stateLabel.className = "student-notification-state";
    stateLabel.textContent = item.read_at ? "Lest" : "Ny";
    heading.append(title, stateLabel);

    const body = document.createElement("p");
    body.textContent = (
      cancelled
        ? "Læreren har avlyst en planlagt undervisningstime."
        : "Læreren har endret tidspunktet for en planlagt undervisningstime."
    );

    const meta = document.createElement("small");
    const dateText = dateLabel(cancelled ? item.previous_starts_at : item.new_starts_at);
    meta.textContent = dateText
      ? "Berørt time: " + dateText
      : dateLabel(item.created_at);

    copy.append(heading, body, meta);
    card.append(icon, copy);

    if (!item.read_at) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "student-notification-read";
      action.textContent = "Marker som lest";
      action.addEventListener("click", () => markRead(item.id, action));
      card.append(action);
    }

    list.append(card);
  }
}

async function markRead(id, button) {
  if (!state.context || button.disabled) return;
  button.disabled = true;

  const { data, error } = await supabase
    .from("student_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("student_profile_id", state.context.studentId)
    .is("read_at", null)
    .select("id");

  if (error) {
    console.error("Could not mark student notification as read", {
      message: error.message, code: error.code || null
    });
    button.disabled = false;
    button.textContent = "Kunne ikke oppdatere";
    return;
  }
  if (data?.length) await loadNotifications();
}

async function loadNotifications() {
  if (!state.context) return;
  if (state.loading) {
    state.pending = true;
    return;
  }
  state.loading = true;
  try {
    do {
      state.pending = false;
      const { data, error } = await supabase
        .from("student_notifications")
        .select("id, notification_type, subject, previous_starts_at, new_starts_at, created_at, read_at")
        .eq("studio_id", state.context.studioId)
        .eq("student_profile_id", state.context.studentId)
        .in("notification_type", ["lesson_cancelled", "lesson_rescheduled"])
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      render(data || []);
    } while (state.pending);
  } catch (error) {
    console.error("Could not load lesson notifications", {
      message: error?.message || "Unknown error", code: error?.code || null
    });
    const panel = $("studentNotificationsPanel");
    if (panel) panel.hidden = true;
  } finally {
    state.loading = false;
  }
}

function subscribe() {
  if (state.channel) return;
  state.channel = supabase
    .channel("student-lesson-notifications:" + state.context.studentId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "student_notifications",
      filter: "student_profile_id=eq." + state.context.studentId
    }, () => loadNotifications())
    .subscribe(createRealtimeStatusHandler({
      onConnected: () => loadNotifications().catch(error => console.warn("Student notification reconnect refresh failed", { message: error?.message })),
      onDisconnected: ({ status }) => console.warn("Student lesson notification sync interrupted", { status })
    }));
}

async function init() {
  const panel = $("studentNotificationsPanel");
  if (!panel) return;
  try {
    state.context = await getStudentContext();
    if (!state.context) return;
    await loadNotifications();
    subscribe();
    bindRefreshLifecycle(supabase, state.channel, loadNotifications, {
      onOffline: () => console.warn("Student notification sync paused: browser offline"),
      onOnline: () => console.info("Student notification sync resuming after network recovery")
    });
  } catch (error) {
    console.error("Student notifications initialization failed", {
      message: error?.message || "Unknown error", code: error?.code || null
    });
  }
}

init();
