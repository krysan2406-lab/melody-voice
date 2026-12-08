import { supabase } from "./core/supabase-client.js";

const $ = (selector) => document.querySelector(selector);
const grid = $("#studentCalendarGrid");
const heading = $("#studentCalendarHeading");
const count = $("#studentCalendarCount");
const detailDialog = $("#studentLessonDialog");
const detailHost = $("#studentLessonDetails");

const state = {
  student: null,
  studioId: null,
  studioName: "Melody Voice",
  timezone: "Europe/Oslo",
  lessons: [],
  cursor: new Date(),
  selectedDate: "",
  view: "month",
  loading: false
};

const locale = () => ({
  uk: "uk-UA",
  ru: "ru-RU",
  no: "nb-NO"
}[document.documentElement.lang] || "nb-NO");

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
})[char]);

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

function setStudentIdentity(profile, user, studioName) {
  const name = profile.preferred_name?.trim() || user.email?.split("@")[0] || "Elev";
  const email = profile.email?.trim() || user.email || "";

  document.querySelectorAll(".sidebar-user-copy strong, .top-profile-copy strong, .dropdown-user strong")
    .forEach((node) => { node.textContent = name; });

  document.querySelectorAll(".avatar").forEach((node) => {
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2)
      .map((part) => part[0]).join("").toUpperCase() || "E";
    node.textContent = initials;
  });

  const sidebarRole = $(".sidebar-user-copy span");
  if (sidebarRole) sidebarRole.textContent = `Elev · ${studioName}`;
  const topRole = $(".top-profile-copy span");
  if (topRole) topRole.textContent = "Elev";
  const studioLabel = $(".student-studio-name");
  if (studioLabel) studioLabel.textContent = studioName;

  const emailLabel = $("[data-student-email]");
  if (emailLabel) emailLabel.textContent = email;
}

function showCalendarError(message) {
  if (grid) {
    grid.className = "student-calendar-grid day-view";
    grid.innerHTML = `<div class="student-calendar-empty"><span>✳</span><strong>Kunne ikke laste kalenderen</strong><small>${escapeHtml(message)}</small></div>`;
  }
  if (count) count.textContent = "—";
}

async function loadStudentContext() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) {
    location.replace("./login.html");
    return false;
  }

  const { data: membership, error: membershipError } = await supabase
    .from("studio_members")
    .select("id, studio_id")
    .eq("user_id", session.user.id)
    .eq("role", "student")
    .eq("status", "active")
    .maybeSingle();
  if (membershipError) throw membershipError;
  if (!membership) throw new Error("Elevkontoen har ikke et aktivt medlemskap.");

  const [
    { data: profile, error: profileError },
    { data: studio, error: studioError }
  ] = await Promise.all([
    supabase.from("student_profiles")
      .select("id, studio_id, studio_member_id, preferred_name, email")
      .eq("studio_member_id", membership.id)
      .eq("studio_id", membership.studio_id)
      .maybeSingle(),
    supabase.from("studios")
      .select("name, timezone")
      .eq("id", membership.studio_id)
      .maybeSingle()
  ]);
  if (profileError) throw profileError;
  if (studioError) throw studioError;
  if (!profile) throw new Error("Elevprofilen er ikke koblet til denne kontoen.");

  state.student = profile;
  state.studioId = membership.studio_id;
  state.studioName = studio?.name?.trim() || "Melody Voice";
  state.timezone = studio?.timezone || "Europe/Oslo";
  setStudentIdentity(profile, session.user, state.studioName);
  return true;
}

async function loadStudentLessons() {
  if (!state.student || state.loading) return;
  state.loading = true;
  try {
    const { data, error } = await supabase
      .from("lessons")
      .select("id, student_profile_id, subject, starts_at, duration_minutes, delivery_mode, topic, status, package_id")
      .eq("studio_id", state.studioId)
      .eq("student_profile_id", state.student.id)
      .order("starts_at", { ascending: true })
      .limit(1000);
    if (error) throw error;
    state.lessons = normalizeLessons(data);
    render();
  } finally {
    state.loading = false;
  }
}

function lessonsFor(key) {
  return state.lessons.filter((lesson) => lesson.date === key);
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
    return `<span class="student-calendar-mini ${classes}" data-student-event="${escapeHtml(lesson.id)}">${escapeHtml(lesson.time)} · ${subjectLabel(lesson.subject)}</span>`;
  }
  return `<button type="button" class="student-calendar-event ${classes}" data-student-event="${escapeHtml(lesson.id)}">
    <span class="student-event-time">${escapeHtml(lesson.time)}–${escapeHtml(end)}</span>
    <strong>${escapeHtml(lesson.topic || (lesson.subject === "piano" ? "Pianotime" : "Sangtime"))}</strong>
    <small>${subjectLabel(lesson.subject)} · ${Number(lesson.duration_minutes)} min · ${escapeHtml(lesson.delivery_mode === "online" ? "Online" : lesson.delivery_mode)}</small>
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

function render() {
  if (!grid || !heading) return;
  const cursorKey = dateKey(state.cursor);
  const monthTitle = formatDateKey(cursorKey, { month: "long", year: "numeric" });
  const title = monthTitle.charAt(0).toLocaleUpperCase(locale()) + monthTitle.slice(1);
  heading.textContent = title;
  const monthLabel = $("#studentCalendarMonthLabel");
  if (monthLabel) monthLabel.textContent = title;

  if (state.view === "month") renderMonth();
  else if (state.view === "week") renderWeek();
  else renderDay();

  const upcoming = state.lessons.filter((lesson) =>
    lesson.status === "scheduled" && new Date(lesson.starts_at).getTime() >= Date.now()
  ).length;
  if (count) count.textContent = `${String(upcoming).padStart(2, "0")} TIMER`;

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
    ["Format", lesson.delivery_mode === "online" ? "Online" : lesson.delivery_mode],
    ["Status", statusLabel(lesson.status)]
  ];
  detailHost.innerHTML = rows.map(([label, value]) =>
    `<div class="student-lesson-detail-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`
  ).join("");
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
      state.view = "day";
      render();
    }
  });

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
  grid.innerHTML = '<div class="student-calendar-empty"><span>♪</span><strong>Laster kalenderen</strong></div>';

  try {
    const ready = await loadStudentContext();
    if (!ready) return;
    bindControls();
    await loadStudentLessons();

    window.addEventListener("focus", () => {
      loadStudentLessons().catch((error) => {
        console.error("Student calendar refresh failed", { message: error?.message || "Unknown error" });
      });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        loadStudentLessons().catch((error) => {
          console.error("Student calendar refresh failed", { message: error?.message || "Unknown error" });
        });
      }
    });
  } catch (error) {
    console.error("Student calendar initialization failed", {
      message: error?.message || "Unknown error"
    });
    showCalendarError("Oppdater siden eller kontakt læreren hvis problemet fortsetter.");
  }
}

init();
