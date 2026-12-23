import { escapeHtml } from "./core/security.js";
import { setStudentMetric, markStudentMetricError } from "./student-dashboard-metrics.js?v=20261216-roll1";
import { createQueuedRefresh, bindRefreshLifecycle } from "./core/refresh-lifecycle.js?v=20261218-realtime1";
import { createStudentCalendarRealtimeChannels } from "./student-calendar-realtime.js?v=20261220-realtime-split1";
import { readPages, readInBatches } from "./core/query-pages.js";
function modeLabel(mode) { return mode === "online" ? "Online" : mode === "in_person" ? "Fysisk" : "Ukjent format"; }
function modeIcon(mode) { const online = mode === "online"; if (!online && mode !== "in_person") return ""; return '<svg class="lesson-mode-icon '+(online?'mode-online':'mode-physical')+'" viewBox="0 0 24 24" role="img" aria-label="'+modeLabel(mode)+'"><title>'+modeLabel(mode)+'</title>'+(online?'<rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/>':'<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>')+'</svg>'; }
import { supabase } from "./core/supabase-client.js";
import { getStudentContext } from "./student-auth-context.js?v=20261218-membership1";
import { calculatePackageTimeBalances, formatPackageTime } from "./core/package-time.js?v=20261220-minute-only2";

const $ = (selector) => document.querySelector(selector);
const grid = $("#studentCalendarGrid");
const heading = $("#studentCalendarHeading");
const count = $("#studentCalendarCount");
const detailDialog = $("#studentLessonDialog");
const detailHost = $("#studentLessonDetails");
const overviewSelection = $("#studentCalendarSelection");
const overviewLessons = $("#studentCalendarSelectedLessons");
const overviewSwitch = $(".student-overview-calendar-switch");

const state = {
  student: null,
  studioId: null,
  studioName: "Melody Voice",
  timezone: "Europe/Oslo",
  lessons: [],
  packages: [],
  notifications: [],
  notificationLoading: false,
  notificationLoaded: false,
  notificationLoadError: false,
  notificationActionError: false,
  notificationUpdating: false,
  notificationLimit: 10,
  realtimeChannels: [],
  realtimeStatus: "connecting",
  refreshing: false,
  cursor: new Date(),
  selectedDate: "",
  view: "month",
  loading: false
};

function setCalendarRealtimeStatus(status) {
  state.realtimeStatus = status;
  const node = document.getElementById("studentCalendarSyncStatus");
  if (!node) return;
  const language = locale().slice(0, 2);
  const messages = {
    no: {
      connecting: "Kobler til kalendersynkronisering …",
      reconnecting: "Tilkoblingen ble avbrutt. Synkroniserer på nytt …",
      offline: "Ingen internettforbindelse. Viser sist lastede kalenderdata.",
      connected: "Kalenderen er synkronisert."
    },
    en: {
      connecting: "Connecting calendar sync …",
      reconnecting: "Connection interrupted. Reconnecting …",
      offline: "No internet connection. Showing the last loaded calendar data.",
      connected: "Calendar is synchronized."
    },
    uk: {
      connecting: "Підключення синхронізації календаря …",
      reconnecting: "Зв'язок перервано. Повторна синхронізація …",
      offline: "Немає інтернет-з'єднання. Показано останні завантажені дані.",
      connected: "Календар синхронізовано."
    },
    ru: {
      connecting: "Подключение синхронизации календаря …",
      reconnecting: "Соединение прервано. Повторная синхронизация …",
      offline: "Нет подключения к интернету. Показаны последние загруженные данные.",
      connected: "Календарь синхронизирован."
    }
  };
  node.dataset.state = status;
  node.textContent = (messages[language] || messages.no)[status] || messages.no.reconnecting;
  node.hidden = status === "connected";
}

const locale = () => ({
  en: "en-GB",
  uk: "uk-UA",
  ru: "ru-RU",
  no: "nb-NO"
}[document.documentElement.lang] || "nb-NO");



function dateParts(value, timezone = state.timezone) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function dateKey(value) {
  const parts = dateParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function dateFromKey(key) {
  return new Date(`${key}T12:00:00Z`);
}

function addDays(key, amount) {
  const [year, month, day] = key.split("-").map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + amount, 12));
  return result.toISOString().slice(0, 10);
}

function weekdayOffset(key) {
  const [year, month, day] = key.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay() + 6) % 7;
}

function weekStart(key) {
  return addDays(key, -weekdayOffset(key));
}

function formatDateKey(key, options = { day: "numeric", month: "long", year: "numeric" }) {
  return new Intl.DateTimeFormat(locale(), { ...options, timeZone: "UTC" })
    .format(dateFromKey(key));
}

function formatTime(value) {
  return new Intl.DateTimeFormat(locale(), {
    timeZone: state.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(new Date(value));
}

function subjectLabel(subject) {
  return subject === "piano" ? "Piano" : "Vokal";
}

function statusLabel(status) {
  return ({
    scheduled: "Planlagt",
    completed: "Gjennomført",
    cancelled: "Avlyst"
  })[status] || "Planlagt";
}

function normalizeLessons(rows) {
  return (rows || []).map((lesson) => ({
    ...lesson,
    date: dateKey(lesson.starts_at),
    time: formatTime(lesson.starts_at),
    endAt: new Date(new Date(lesson.starts_at).getTime() + Number(lesson.duration_minutes) * 60000)
  })).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}


function showCalendarError(message) {
  document.body.dataset.studentCalendarError = "true";
  if (!grid) return;

  grid.hidden = false;
  if (overviewSelection) overviewSelection.hidden = true;
  grid.className = "student-calendar-grid day-view";
  const panel = document.createElement("div");
  panel.className = "student-calendar-empty student-calendar-error";
  const mark = document.createElement("span");
  mark.textContent = "✳";
  const title = document.createElement("strong");
  title.textContent = "Kunne ikke laste kalenderen";
  const copy = document.createElement("small");
  copy.textContent = message || "Oppdater siden og prøv igjen.";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "student-calendar-retry";
  retry.textContent = "Last inn på nytt";
  retry.addEventListener("click", () => window.location.reload(), { once: true });
  panel.append(mark, title, copy, retry);
  grid.replaceChildren(panel);
  if (count) count.textContent = "—";
}

async function loadStudentContext() {
  const context = await getStudentContext();
  if (!context) return false;

  state.student = context.student;
  state.studioId = context.studioId;
  state.studioName = context.studioName;
  state.timezone = context.timezone;
  return true;
}

async function loadStudentLessons() {
  if (!state.student || state.loading) return;
  state.loading = true;
  try {
    const data = await readPages(() => supabase
      .from("lessons")
      .select("id, student_profile_id, subject, starts_at, duration_minutes, delivery_mode, location, topic, status, package_id")
      .eq("studio_id", state.studioId)
      .eq("student_profile_id", state.student.id)
      .order("starts_at", { ascending: true }).order("id"));
    state.lessons = normalizeLessons(data);
    setStudentMetric("studentRegisteredLessonCount", state.lessons.length);
    setStudentMetric("studentCompletedLessonCount", state.lessons.filter(lesson => lesson.status === "completed").length);
    render();
  } catch (error) {
    markStudentMetricError("studentRegisteredLessonCount");
    markStudentMetricError("studentCompletedLessonCount");
    throw error;
  } finally {
    state.loading = false;
  }
}

function lessonsFor(key) {
  return state.lessons.filter((lesson) => lesson.date === key);
}

async function loadStudentPackages() {
  const host = document.getElementById("studentPackageContent");
  if (!host || !state.student) return;

  const [packages, ledger, lessons] = await Promise.all([
    readPages(() => supabase
      .from("lesson_packages")
      .select("id, subject, duration_minutes, total_lessons, total_ms, status, payment_status, purchased_at, created_at")
      .eq("studio_id", state.studioId)
      .eq("student_profile_id", state.student.id)
      .order("created_at", { ascending: false }).order("id")),
    Promise.resolve().then(async () => {
      const rows = await readPages(() => supabase
        .from("lesson_packages")
        .select("id")
        .eq("studio_id", state.studioId)
        .eq("student_profile_id", state.student.id));
      const ids = rows.map((pkg) => pkg.id);
      return ids.length ? readInBatches(ids, batch => supabase.from("lesson_package_ledger")
        .select("package_id, entry_type, quantity_ms")
        .eq("studio_id", state.studioId)
        .in("package_id", batch).order("id")) : [];
    }),
    readPages(() => supabase.from("lessons")
      .select("package_id, status, duration_minutes")
      .eq("studio_id", state.studioId)
      .eq("student_profile_id", state.student.id)
      .eq("status", "scheduled"))
  ]);

  const packageTime = calculatePackageTimeBalances(packages, ledger, lessons);
  state.packages = packages.map((pkg) => {
    const totalMs = Math.max(0, Number(pkg.total_ms) || 0);
    const remainingMs = Math.max(0, packageTime.balances.get(pkg.id) || 0);
    const workedMs = Math.max(0, totalMs - remainingMs);
    const reservedMs = Math.max(0, packageTime.reservations.get(pkg.id) || 0);
    const availableMs = Math.max(0, packageTime.available.get(pkg.id) || 0);
    return { ...pkg, totalMs, remainingMs, workedMs, reservedMs, availableMs };
  });

  const active = state.packages.filter((pkg) =>
    pkg.status === "active" && pkg.payment_status === "paid" && pkg.remainingMs > 0
  );
  if (!active.length) {
    host.innerHTML = '<div class="student-empty-state"><span class="student-empty-icon" aria-hidden="true">✳</span><strong>Ingen aktiv pakke ennå</strong><p>Når læreren din registrerer en undervisningspakke, vises timer og fremgang her.</p></div>';
    return;
  }

  const language = (document.documentElement.lang || "no").slice(0, 2);
  host.innerHTML = active.map((pkg) => {
    const progress = pkg.totalMs > 0
      ? Math.min(100, Math.round((pkg.workedMs / pkg.totalMs) * 100)) : 0;
    const subject = pkg.subject === "piano" ? "Piano" : "Vokal";
    const subjectLabel = language === "en" && pkg.subject !== "piano" ? "Voice" : subject;
    const totalLabel = formatPackageTime(pkg.totalMs);
    const workedLabel = formatPackageTime(pkg.workedMs);
    const remainingLabel = formatPackageTime(pkg.remainingMs);
    const reservedLabel = formatPackageTime(pkg.reservedMs);
    const availableLabel = formatPackageTime(pkg.availableMs);
    const copy = language === "uk"
      ? { total: "Усього в пакеті", worked: "Відпрацьовано", remaining: "Залишилося", reserved: "Зарезервовано", available: "Доступно для бронювання" }
      : language === "ru"
        ? { total: "Всего в пакете", worked: "Отработано", remaining: "Осталось", reserved: "Зарезервировано", available: "Доступно для бронирования" }
        : language === "en"
          ? { total: "Total package time", worked: "Completed", remaining: "Remaining", reserved: "Reserved", available: "Available to book" }
          : { total: "Totalt i pakken", worked: "Gjennomført", remaining: "Gjenstår", reserved: "Reservert", available: "Tilgjengelig for booking" };
    return '<article class="student-live-package">' +
      '<div class="student-live-package-top"><span>' + subjectLabel + ' · ' + Number(pkg.duration_minutes) + (language === "en" ? ' min per lesson' : ' min per time') + '</span><strong>' + remainingLabel + '</strong></div>' +
      '<div class="student-live-package-progress"><i style="width:' + progress + '%"></i></div>' +
      '<small>' + copy.total + ': ' + totalLabel + ' · ' + copy.worked + ': ' + workedLabel + '</small>' +
      '<small>' + copy.remaining + ': ' + remainingLabel + '</small>' +
      '<small>' + copy.reserved + ': ' + reservedLabel + ' · ' + copy.available + ': ' + availableLabel + '</small>' +
      '</article>';
  }).join("");
}

function notificationCopy(type) {
  const language = locale().slice(0, 2);
  const copy = {
    en: {"cancelled":"Lesson cancelled","rescheduled":"Lesson rescheduled","cancelledText":"Your teacher has cancelled this lesson.","rescheduledText":"Your teacher has changed the time of this lesson.","previous":"Previous time","next":"New time","subject":"Subject","read":"Read","markRead":"Mark as read","markAll":"Mark all as read","unread":"unread","updated":"Updated","empty":"No lesson changes yet.","noMatches":"No events found.","loadError":"Could not load changes. Refresh the page and try again.","saveError":"Could not mark all selected notifications as read. Please try again."},
    no: {
      cancelled: "Undervisningstime avlyst",
      rescheduled: "Undervisningstime flyttet",
      cancelledText: "Læreren din har avlyst denne timen.",
      rescheduledText: "Læreren din har endret tidspunktet for denne timen.",
      previous: "Tidligere tidspunkt",
      next: "Nytt tidspunkt",
      subject: "Fag",
      read: "Lest",
      markRead: "Marker som lest",
      markAll: "Marker alle som lest",
      unread: "uleste",
      updated: "Oppdatert",
      empty: "Ingen endringer i undervisningen ennå.",
      noMatches: "Ingen hendelser funnet.",
      loadError: "Kunne ikke hente endringer. Oppdater siden og prøv igjen.",
      saveError: "Kunne ikke merke alle valgte varsler som lest. Prøv igjen."
    },
    uk: {
      cancelled: "Урок скасовано",
      rescheduled: "Урок перенесено",
      cancelledText: "Викладач скасував запланований урок.",
      rescheduledText: "Викладач змінив дату або час уроку.",
      previous: "Попередній час",
      next: "Новий час",
      subject: "Предмет",
      read: "Прочитано",
      markRead: "Позначити як прочитане",
      markAll: "Позначити всі як прочитані",
      unread: "непрочитаних",
      updated: "Оновлено",
      empty: "Змін у заняттях ще немає.",
      noMatches: "За вибраними фільтрами нічого не знайдено.",
      loadError: "Не вдалося завантажити зміни. Оновіть сторінку та спробуйте ще раз.",
      saveError: "Не вдалося позначити всі вибрані сповіщення як прочитані. Спробуйте ще раз."
    },
    ru: {
      cancelled: "Урок отменён",
      rescheduled: "Урок перенесён",
      cancelledText: "Преподаватель отменил запланированный урок.",
      rescheduledText: "Преподаватель изменил дату или время урока.",
      previous: "Предыдущее время",
      next: "Новое время",
      subject: "Предмет",
      read: "Прочитано",
      markRead: "Отметить как прочитанное",
      markAll: "Отметить все как прочитанные",
      unread: "непрочитанных",
      updated: "Обновлено",
      empty: "Изменений в занятиях пока нет.",
      noMatches: "По выбранным фильтрам ничего не найдено.",
      loadError: "Не удалось загрузить изменения. Обновите страницу и попробуйте ещё раз.",
      saveError: "Не удалось отметить все выбранные уведомления как прочитанные. Попробуйте ещё раз."
    }
  };
  return copy[language] || copy.no;
}

function formatNotificationDate(value) {
  return new Intl.DateTimeFormat(locale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: state.timezone,
    hourCycle: "h23"
  }).format(new Date(value));
}

function renderStudentNotifications() {
  const panel = $("#studentLessonNotifications");
  const host = $("#studentLessonNotificationList");
  const count = $("#studentLessonNotificationCount");
  const markAll = $("#studentNotificationsMarkAllRead");
  if (!panel || !host) return;

  const copy = notificationCopy();
  const unread = state.notifications.filter((item) => !item.read_at);
  const more = $("#studentHistoryMore");
  const status = $("#studentHistoryStatus");
  const type = $("#studentHistoryType")?.value || "";
  const readState = $("#studentHistoryRead")?.value || "";
  const filtered = state.notifications.filter(item =>
    (!type || item.notification_type === type) &&
    (!readState || (readState === "read" ? Boolean(item.read_at) : !item.read_at))
  );
  panel.hidden = !state.notificationLoaded && !state.notificationLoadError;
  if (count) {
    const countText = state.notificationLoaded ? String(unread.length) : "—";
    if (count.textContent !== countText) count.textContent = countText;
    count.classList.toggle("has-unread", state.notificationLoaded && unread.length > 0);
    const label = state.notificationLoaded ? unread.length + " " + copy.unread : copy.loadError;
    count.setAttribute("aria-label", label);
    count.title = label;
  }
  if (markAll) {
    markAll.hidden = !state.notificationLoaded || unread.length === 0;
    markAll.disabled = state.notificationUpdating;
    markAll.textContent = copy.markAll;
  }
  if (more) more.hidden = !state.notificationLoaded || filtered.length <= state.notificationLimit;
  if (status) {
    const error = state.notificationActionError ? copy.saveError : state.notificationLoadError ? copy.loadError : "";
    status.hidden = !error;
    status.dataset.error = String(Boolean(error));
    if (status.textContent !== error) status.textContent = error;
  }
  host.replaceChildren();
  if (!state.notificationLoaded) return;
  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.className = "student-history-empty";
    empty.textContent = state.notifications.length ? copy.noMatches : copy.empty;
    host.append(empty);
    return;
  }
  for (const notification of filtered.slice(0, state.notificationLimit)) {
    const cancelled = notification.notification_type === "lesson_cancelled";
    const card = document.createElement("article");
    card.className = "student-notification-card " +
      (notification.read_at ? "is-read" : "is-unread") +
      (cancelled ? " is-cancelled" : " is-rescheduled");

    const icon = document.createElement("span");
    icon.className = "student-notification-icon";
    // Same calendar-with-clock / calendar-with-cross glyphs as teacher history.
    icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18"/>' +
      (cancelled ? '<path d="m9 12 6 6m0-6-6 6"/>' : '<circle cx="12" cy="15" r="4"/><path d="M12 13v2l2 1"/>') + '</svg>';
    icon.setAttribute("aria-hidden", "true");

    const content = document.createElement("div");
    content.className = "student-notification-content";

    const title = document.createElement("h3");
    title.textContent = cancelled ? copy.cancelled : copy.rescheduled;
    const description = document.createElement("p");
    description.textContent = cancelled ? copy.cancelledText : copy.rescheduledText;

    const detail = document.createElement("div");
    detail.className = "student-notification-detail";
    const previous = document.createElement("div");
    const previousLabel = document.createElement("span");
    previousLabel.textContent = copy.previous;
    const previousValue = document.createElement("strong");
    previousValue.textContent = formatNotificationDate(notification.previous_starts_at);
    previous.append(previousLabel, previousValue);
    detail.append(previous);

    if (!cancelled && notification.new_starts_at) {
      const next = document.createElement("div");
      const nextLabel = document.createElement("span");
      nextLabel.textContent = copy.next;
      const nextValue = document.createElement("strong");
      nextValue.textContent = formatNotificationDate(notification.new_starts_at);
      next.append(nextLabel, nextValue);
      detail.append(next);
    }

    const meta = document.createElement("div");
    meta.className = "student-notification-meta";
    const created = document.createElement("time");
    created.dateTime = notification.created_at;
    created.textContent = copy.updated + " · " + formatNotificationDate(notification.created_at);
    meta.append(created);

    content.append(title, description, detail, meta);
    card.append(icon, content);

    if (!notification.read_at) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "student-notification-read";
      action.dataset.markStudentNotificationRead = notification.id;
      action.textContent = copy.markRead;
      action.disabled = state.notificationUpdating;
      card.append(action);
    } else {
      const read = document.createElement("span");
      read.className = "student-notification-read-state";
      read.textContent = copy.read;
      card.append(read);
    }

    host.append(card);
  }
}

async function loadStudentNotifications() {
  const panel = $("#studentLessonNotifications");
  if (!panel || !state.student || state.notificationLoading || state.notificationUpdating) return;
  state.notificationLoading = true;
  try {
    // Read all pages, not just the latest ten rows, so both filters and the
    // unread badge describe the student's actual complete change history.
    state.notifications = await readPages(() => supabase
      .from("student_notifications")
      .select("id, lesson_id, notification_type, subject, previous_starts_at, new_starts_at, created_at, read_at")
      .eq("studio_id", state.studioId)
      .eq("student_profile_id", state.student.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }));
    state.notificationLoaded = true;
    state.notificationLoadError = false;
  } catch (error) {
    state.notificationLoadError = true;
    console.error("Student lesson notifications could not be loaded", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
  } finally {
    state.notificationLoading = false;
    renderStudentNotifications();
  }
}

async function markStudentNotificationsRead(ids) {
  if (!state.student || state.notificationUpdating || !ids.length) return;
  state.notificationUpdating = true;
  state.notificationActionError = false;
  // Leave the accordion and filters mounted. Disable actions only until saving.
  $("#studentNotificationsMarkAllRead")?.setAttribute("disabled", "");
  $("#studentLessonNotificationList")?.querySelectorAll("[data-mark-student-notification-read]").forEach(button => { button.disabled = true; });
  try {
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100);
      const now = new Date().toISOString();
      const { error } = await supabase
        .from("student_notifications")
        .update({ read_at: now })
        .in("id", batch)
        .eq("studio_id", state.studioId)
        .eq("student_profile_id", state.student.id)
        .is("read_at", null);
      if (error) throw error;
      const saved = new Set(batch);
      state.notifications = state.notifications.map(item =>
        saved.has(item.id) && !item.read_at ? { ...item, read_at: now } : item
      );
    }
  } catch (error) {
    state.notificationActionError = true;
    console.error("Student notifications could not be marked as read", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
  } finally {
    state.notificationUpdating = false;
    renderStudentNotifications();
    // Reconcile against the server even if an earlier batch succeeded and a later one failed.
    refreshStudentData().catch(error => console.error("Student notification refresh failed", { message: error?.message || "Unknown error" }));
  }
}

function markStudentNotificationRead(id) {
  if (state.notifications.some(item => item.id === id && !item.read_at)) return markStudentNotificationsRead([id]);
}

function markAllStudentNotificationsRead() {
  return markStudentNotificationsRead(state.notifications.filter(item => !item.read_at).map(item => item.id));
}

const refreshStudentData = createQueuedRefresh(async () => {
  await Promise.all([loadStudentLessons(), loadStudentPackages(), loadStudentNotifications()]);
});

function subscribeStudentUpdates() {
  if (!state.student || state.realtimeChannels.length) return;
  const refresh = () => refreshStudentData().catch((error) => console.error("Student sync failed", { message: error?.message || "Unknown error" }));
  state.realtimeChannels = createStudentCalendarRealtimeChannels(supabase, {
    studentId: state.student.id,
    studioId: state.studioId,
    onRefresh: refresh,
    onConnected: () => {
      setCalendarRealtimeStatus("connected");
      refresh();
    },
    onDisconnected: ({ status }) => {
      setCalendarRealtimeStatus(typeof navigator !== "undefined" && navigator.onLine === false
        ? "offline" : "reconnecting");
      console.warn("Student calendar realtime channel interrupted", { status });
    },
    onOther: () => setCalendarRealtimeStatus("connecting")
  });
}

function lessonClasses(lesson) {
  return [
    lesson.subject === "piano" ? "is-piano" : "is-vocal",
    lesson.status === "completed" ? "is-completed" : "",
    lesson.status === "cancelled" ? "is-cancelled" : ""
  ].filter(Boolean).join(" ");
}

function eventCard(lesson, compact = false) {
  const end = formatTime(lesson.endAt);
  const classes = lessonClasses(lesson);
  if (compact) {
    return `<span class="student-calendar-mini ${classes}" data-student-event="${escapeHtml(lesson.id)}">${escapeHtml(lesson.time)} · ${subjectLabel(lesson.subject)} ${modeIcon(lesson.delivery_mode)}</span>`;
  }
  return `<button type="button" class="student-calendar-event ${classes}" data-student-event="${escapeHtml(lesson.id)}">
    <span class="student-event-time">${escapeHtml(lesson.time)}–${escapeHtml(end)}</span>
    <strong>${escapeHtml(lesson.topic || (lesson.subject === "piano" ? "Pianotime" : "Sangtime"))}</strong>
    <small>${subjectLabel(lesson.subject)} · ${Number(lesson.duration_minutes)} min · ${escapeHtml(modeLabel(lesson.delivery_mode))} ${modeIcon(lesson.delivery_mode)}</small>
    <em>${statusLabel(lesson.status)}</em>
  </button>`;
}

function weekdayNames() {
  return Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale(), {
      weekday: "short",
      timeZone: "UTC"
    }).format(new Date(Date.UTC(2024, 0, 1 + index, 12)))
  );
}

function renderMonth() {
  const cursorKey = dateKey(state.cursor);
  const [year, month] = cursorKey.split("-").map(Number);
  const firstKey = `${year}-${String(month).padStart(2, "0")}-01`;
  const start = addDays(firstKey, -weekdayOffset(firstKey));
  let html = weekdayNames().map((day) =>
    `<div class="student-calendar-weekday">${escapeHtml(day)}</div>`
  ).join("");

  for (let index = 0; index < 42; index += 1) {
    const key = addDays(start, index);
    const day = Number(key.slice(-2));
    const outside = Number(key.slice(5, 7)) !== month;
    const today = key === dateKey(new Date());
    const lessons = lessonsFor(key);
    html += `<button type="button" class="student-calendar-day ${outside ? "is-outside" : ""} ${key === state.selectedDate ? "is-selected" : ""} ${today ? "is-today" : ""}" data-student-date="${key}">
      <span class="student-day-number">${day}</span>
      <span class="student-day-events">${lessons.slice(0, 2).map((lesson) => eventCard(lesson, true)).join("")}${lessons.length > 2 ? `<small>+${lessons.length - 2}</small>` : ""}</span>
    </button>`;
  }
  grid.className = "student-calendar-grid month-view";
  grid.innerHTML = html;
}

function renderWeek() {
  const start = weekStart(dateKey(state.cursor));
  const days = weekdayNames();
  grid.className = "student-calendar-grid week-view";
  grid.innerHTML = Array.from({ length: 7 }, (_, index) => {
    const key = addDays(start, index);
    const lessons = lessonsFor(key);
    return `<section class="student-calendar-week-column ${key === dateKey(new Date()) ? "is-today" : ""}" data-student-date="${key}">
      <button type="button" class="student-calendar-week-head" data-student-date="${key}">
        <span>${escapeHtml(days[index])}</span><strong>${Number(key.slice(-2))}</strong>
      </button>
      <div class="student-calendar-week-events">${lessons.length ? lessons.map((lesson) => eventCard(lesson)).join("") : '<span class="student-calendar-no-event">—</span>'}</div>
    </section>`;
  }).join("");
}

function renderDay() {
  const key = state.selectedDate;
  const lessons = lessonsFor(key);
  grid.className = "student-calendar-grid day-view";
  grid.innerHTML = `<div class="student-calendar-day-focus">
    <p class="eyebrow">${escapeHtml(formatDateKey(key, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</p>
    ${lessons.length ? lessons.map((lesson) => eventCard(lesson)).join("") : '<div class="student-calendar-empty"><span>♪</span><strong>Ingen undervisning denne dagen</strong><small>Det er ingen registrerte timer på denne datoen.</small></div>'}
  </div>`;
}

// The dashboard mirrors the teacher's compact calendar without sharing teacher permissions or data.
function renderOverviewCalendar() {
  const key = dateKey(state.cursor);
  const [year, month] = key.split("-").map(Number);
  const firstKey = key.slice(0, 7) + "-01";
  const firstOffset = weekdayOffset(firstKey);
  const monthDays = new Date(Date.UTC(year, month, 0, 12)).getUTCDate();
  const start = state.view === "week" ? weekStart(key) : addDays(firstKey, -firstOffset);
  const visibleCount = state.view === "week" ? 7 : Math.ceil((firstOffset + monthDays) / 7) * 7;
  const today = dateKey(new Date());
  const selected = state.selectedDate;
  grid.hidden = state.view === "day";
  grid.className = "student-calendar-grid student-overview-calendar-grid";

  if (!grid.hidden) {
    const days = weekdayNames().map(day => `<span class="student-overview-calendar-weekday">${escapeHtml(day)}</span>`).join("");
    const buttons = Array.from({ length: visibleCount }, (_, index) => {
      const date = addDays(start, index);
      const lessons = lessonsFor(date);
      const outside = state.view === "month" && date.slice(0, 7) !== firstKey.slice(0, 7);
      const classes = ["student-overview-calendar-day", date === selected ? "is-selected" : "", date === today ? "is-today" : "", outside ? "is-outside" : ""].filter(Boolean).join(" ");
      const dayLabel = formatDateKey(date, { weekday: "long", day: "numeric", month: "long" });
      const lessonCount = window.classroomTranslateText?.(lessons.length + (lessons.length === 1 ? " TIME" : " TIMER")) || String(lessons.length);
      return `<button type="button" class="${classes}" data-student-date="${date}" aria-pressed="${date === selected}" aria-label="${escapeHtml(dayLabel + ", " + lessonCount)}">
        <span class="student-overview-calendar-number">${Number(date.slice(-2))}</span>
        <span class="student-overview-calendar-meta">${lessons.length ? `<i aria-hidden="true"></i><small>${lessons.length}</small>` : ""}</span>
      </button>`;
    }).join("");
    grid.innerHTML = days + buttons;
  } else {
    grid.replaceChildren();
  }

  const selectedLabel = $("#studentCalendarSelectedLabel");
  if (selectedLabel) selectedLabel.textContent = formatDateKey(selected, { weekday: "long", day: "numeric", month: "long" });
  const lessons = lessonsFor(selected);
  if (count) count.textContent = lessons.length + (lessons.length === 1 ? " TIME" : " TIMER");
  if (overviewLessons) {
    overviewLessons.innerHTML = lessons.length ? lessons.map(lesson => `<button type="button" class="student-overview-calendar-lesson ${lessonClasses(lesson)}" data-student-event="${escapeHtml(lesson.id)}">
      <time>${escapeHtml(lesson.time)}</time><span class="student-overview-calendar-dot" aria-hidden="true"></span>
      <span class="student-overview-calendar-lesson-copy"><strong>${escapeHtml(subjectLabel(lesson.subject))}</strong><small>${escapeHtml(lesson.topic || "Undervisningstime")} · ${escapeHtml(statusLabel(lesson.status))}</small></span>
      <span class="student-overview-calendar-duration">${escapeHtml(lesson.time)}–${escapeHtml(formatTime(lesson.endAt))} ${modeIcon(lesson.delivery_mode)}</span>
    </button>`).join("") : '<p class="student-overview-calendar-empty">Ingen undervisning denne dagen</p>';
  }
  overviewSelection.hidden = false;
  if (overviewSwitch) overviewSwitch.dataset.view = state.view;
  if (state.view === "week") heading.textContent = formatDateKey(start, { day: "numeric", month: "short" }) + " – " + formatDateKey(addDays(start, 6), { day: "numeric", month: "short", year: "numeric" });
  if (state.view === "day") heading.textContent = formatDateKey(selected, { day: "numeric", month: "short", year: "numeric" });
}

function render() {
  if (!grid || !heading) return;
  const cursorKey = dateKey(state.cursor);
  const monthTitle = formatDateKey(cursorKey, { month: "long", year: "numeric" });
  const title = monthTitle.charAt(0).toLocaleUpperCase(locale()) + monthTitle.slice(1);
  heading.textContent = title;
  const monthLabel = $("#studentCalendarMonthLabel");
  if (monthLabel) monthLabel.textContent = title;

  if (overviewSelection) {
    renderOverviewCalendar();
  } else {
    if (state.view === "month") renderMonth();
    else if (state.view === "week") renderWeek();
    else renderDay();

    const upcoming = state.lessons.filter((lesson) =>
      lesson.status === "scheduled" && new Date(lesson.starts_at).getTime() >= Date.now()
    ).length;
    if (count) count.textContent = `${String(upcoming)} TIMER`;
  }

  document.querySelectorAll("[data-student-view]").forEach((button) => {
    const active = button.dataset.studentView === state.view;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  window.classroomRefreshTranslations?.();
}

function openLessonDetail(id) {
  const lesson = state.lessons.find((item) => item.id === id);
  if (!lesson || !detailDialog || !detailHost) return;

  $("#studentLessonTitle").textContent = lesson.topic?.trim() || "Undervisningstime";
  const rows = [
    ["Dato", formatDateKey(lesson.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })],
    ["Tid", `${lesson.time}–${formatTime(lesson.endAt)}`],
    ["Fag", subjectLabel(lesson.subject)],
    ["Varighet", `${lesson.duration_minutes} min`],
    ["Format", modeLabel(lesson.delivery_mode)],
    ...(lesson.delivery_mode === "in_person" && lesson.location ? [["Sted", lesson.location]] : []),
    ["Status", statusLabel(lesson.status)]
  ];
  detailHost.innerHTML = rows.map(([label, value]) =>
    `<div class="student-lesson-detail-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`
  ).join("");
  const joinRoom = $("#studentJoinLesson");
  if (joinRoom) {
    const canJoin = lesson.status === "scheduled" && lesson.delivery_mode === "online";
    joinRoom.hidden = !canJoin;
    joinRoom.href = canJoin ? `./lesson.html?lesson_id=${encodeURIComponent(lesson.id)}` : "./lesson.html";
    const language = (document.documentElement.lang || "no").slice(0, 2);
    joinRoom.textContent = ({ en: "Go to classroom ↗", no: "Gå til undervisningsrommet ↗", uk: "Перейти до відеокімнати ↗", ru: "Перейти в видеокомнату ↗" })[language] || "Gå til undervisningsrommet ↗";
  }
  detailDialog.hidden = false;
  document.body.classList.add("student-lesson-open");
  detailDialog.querySelector(".student-lesson-close")?.focus();
}

function closeLessonDetail() {
  if (detailDialog) detailDialog.hidden = true;
  document.body.classList.remove("student-lesson-open");
}

function bindControls() {
  $("#studentCalendarPrev")?.addEventListener("click", () => {
    const current = dateKey(state.cursor);
    const next = state.view === "month"
      ? (() => {
          const [year, month] = current.split("-").map(Number);
          return new Date(Date.UTC(year, month - 2, 15, 12));
        })()
      : dateFromKey(addDays(current, state.view === "week" ? -7 : -1));
    state.cursor = next;
    state.selectedDate = dateKey(next);
    render();
  });

  $("#studentCalendarNext")?.addEventListener("click", () => {
    const current = dateKey(state.cursor);
    const next = state.view === "month"
      ? (() => {
          const [year, month] = current.split("-").map(Number);
          return new Date(Date.UTC(year, month, 15, 12));
        })()
      : dateFromKey(addDays(current, state.view === "week" ? 7 : 1));
    state.cursor = next;
    state.selectedDate = dateKey(next);
    render();
  });

  $("#studentCalendarToday")?.addEventListener("click", () => {
    state.cursor = new Date();
    state.selectedDate = dateKey(new Date());
    render();
  });

  document.querySelectorAll("[data-student-view]").forEach((button) => {
    button.addEventListener("click", () => {
      state.view = button.dataset.studentView;
      render();
    });
  });

  grid?.addEventListener("click", (event) => {
    const lesson = event.target.closest("[data-student-event]");
    if (lesson) {
      event.preventDefault();
      openLessonDetail(lesson.dataset.studentEvent);
      return;
    }
    const day = event.target.closest("[data-student-date]");
    if (day) {
      state.selectedDate = day.dataset.studentDate;
      state.cursor = dateFromKey(state.selectedDate);
      if (!overviewSelection) state.view = "day";
      render();
    }
  });

  overviewLessons?.addEventListener("click", (event) => {
    const lesson = event.target.closest("[data-student-event]");
    if (lesson) openLessonDetail(lesson.dataset.studentEvent);
  });

  $("#studentLessonNotificationList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mark-student-notification-read]");
    if (button) markStudentNotificationRead(button.dataset.markStudentNotificationRead);
  });
  $("#studentNotificationsMarkAllRead")?.addEventListener("click", markAllStudentNotificationsRead);
  const historyToggle = $("#studentHistoryToggle");
  const historyBody = $("#studentHistoryBody");
  historyToggle?.addEventListener("click", () => {
    const open = historyToggle.getAttribute("aria-expanded") !== "true";
    historyToggle.setAttribute("aria-expanded", String(open));
    historyBody?.classList.toggle("is-open", open);
    if (historyBody) historyBody.inert = !open;
  });
  for (const filter of [$("#studentHistoryType"), $("#studentHistoryRead")]) {
    filter?.addEventListener("change", () => {
      state.notificationLimit = 10;
      renderStudentNotifications();
    });
  }
  $("#studentHistoryMore")?.addEventListener("click", () => {
    state.notificationLimit += 10;
    renderStudentNotifications();
  });
  window.addEventListener("classroom-language-change", () => { renderStudentNotifications(); loadStudentPackages().catch(error => console.warn("Could not refresh packages", error?.message)); });

  detailDialog?.addEventListener("click", (event) => {
    if (event.target.closest("[data-close-student-lesson]")) closeLessonDetail();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && detailDialog && !detailDialog.hidden) closeLessonDetail();
  });
}

async function init() {
  if (!grid) return;
  state.selectedDate = dateKey(new Date());
  state.cursor = dateFromKey(state.selectedDate);
  setCalendarRealtimeStatus("connecting");
  grid.innerHTML = '<div class="student-calendar-empty"><span>♪</span><strong>Laster kalenderen</strong></div>';

  try {
    const ready = await loadStudentContext();
    if (!ready) return;
    bindControls();
    await refreshStudentData();
    document.body.dataset.studentCalendarReady = "true";
    subscribeStudentUpdates();

    bindRefreshLifecycle(supabase, state.realtimeChannels, refreshStudentData, {
      onOffline: () => setCalendarRealtimeStatus("offline"),
      onOnline: () => setCalendarRealtimeStatus("reconnecting")
    });
  } catch (error) {
    console.error("Student calendar initialization failed", {
      message: error?.message || "Unknown error"
    });
    showCalendarError("Oppdater siden eller kontakt læreren hvis problemet fortsetter.");
  }
}

init();
