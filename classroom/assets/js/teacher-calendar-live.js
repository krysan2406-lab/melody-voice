import { escapeHtml } from "./core/security.js";
import { fairTimeBalances, fairTimeMinutes } from "./core/fair-time.js?v=20270101-fair-debt1";
import { readPages, readInBatches } from "./core/query-pages.js";
import { calculatePackageTimeBalances, formatPackageTime } from "./core/package-time.js?v=20261220-minute-only2";
const translateCalendar = (source) => window.classroomTranslateText?.(source) || source;
function modeLabel(mode) {
  return translateCalendar(mode === "online" ? "Online" : mode === "in_person" ? "Fysisk" : "Ukjent format");
}
function modeIcon(mode) {
  const online = mode === "online";
  if (!online && mode !== "in_person") return "";
  const label = modeLabel(mode);
  return '<svg class="lesson-mode-icon '+(online?'mode-online':'mode-physical')+'" viewBox="0 0 24 24" role="img" aria-label="'+escapeHtml(label)+'"><title>'+escapeHtml(label)+'</title>'+(online?'<rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/>':'<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>')+'</svg>';
}
import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);


const state = {
  session: null,
  studio: null,
  studioId: null,
  timezone: "Europe/Oslo",
  availability: { available_days:[1,2,3,4,5], available_from:"10:00", available_to:"18:00", booking_notice_hours:24, booking_window_days:60, buffer_minutes:10 },
  students: [],
  locations: [],
  packages: [],
  packageBalances: new Map(),
  packageReservations: new Map(),
  timeRecords: [],
  lessons: [],
  history: [],
  view: "month",
  cursor: new Date(),
  selectedDate: "",
  selectedStudentId: "",
  editingLessonId: null,
  editingOriginalStartsAt: null,
  busy: false,
  draggedLessonId: null,
  requestedPackageId: "",
  upcomingRefreshTimer: null
};

const activeCalendarLocale = () => {
  const language = String(window.classroomCurrentLanguage?.() || document.documentElement.lang || "no").toLowerCase().split("-")[0];
  return ({ no: "nb-NO", uk: "uk-UA", ru: "ru-RU", en: "en-GB" })[language] || "nb-NO";
};
const calendarLocale = activeCalendarLocale;

function localParts(dateValue) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: state.timezone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(dateValue instanceof Date ? dateValue : new Date(dateValue));
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function localDateKey(dateValue) {
  const p = localParts(dateValue);
  return `${p.year}-${p.month}-${p.day}`;
}

function localTimeValue(dateValue) {
  const p = localParts(dateValue);
  return `${p.hour}:${p.minute}`;
}

function localDateTimeToUtc(dateValue, timeValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const [hour, minute] = timeValue.split(":").map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) {
    throw new Error("Velg en gyldig dato og starttid.");
  }
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 5; i += 1) {
    const p = localParts(new Date(guess));
    const observed = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
    const delta = target - observed;
    if (delta === 0) break;
    guess += delta;
  }
  const candidates = [guess - 3600000, guess, guess + 3600000].filter((candidate) => {
    const p = localParts(new Date(candidate));
    return Number(p.year) === year && Number(p.month) === month &&
      Number(p.day) === day && Number(p.hour) === hour && Number(p.minute) === minute;
  }).sort((a, b) => a - b);
  if (!candidates.length) {
    throw new Error("Dette klokkeslettet finnes ikke på grunn av overgang til/fra sommertid. Velg et annet tidspunkt.");
  }
  return new Date(candidates[0]).toISOString();
}

function formatDate(dateKey, options = { day: "numeric", month: "short" }) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat(calendarLocale(), { ...options, timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

function formatDateTime(value, options = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) {
  return new Intl.DateTimeFormat(calendarLocale(), { ...options, timeZone: state.timezone })
    .format(new Date(value));
}

function addDays(dateKey, count) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + count));
  return date.toISOString().slice(0, 10);
}

function monthLabel(date) {
  const label = new Intl.DateTimeFormat(calendarLocale(), {
    month: "long", year: "numeric", timeZone: state.timezone
  }).format(date);
  return label.charAt(0).toLocaleUpperCase(calendarLocale()) + label.slice(1);
}

function weekStart(date) {
  const key = localDateKey(date);
  const [year, month, day] = key.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  return new Date(`${addDays(key, -((weekday + 6) % 7))}T12:00:00Z`);
}

function studentFor(id) {
  return (state.historicalStudents || state.students).find((student) => student.id === id);
}

function packageFor(id) {
  return state.packages.find((item) => item.id === id);
}

function balanceFor(id) {
  return state.packageBalances.get(id) ?? 0;
}

function fullName(student) {
  return student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";
}

function subjectLabel(subject) {
  return translateCalendar(subject === "piano" ? "Piano" : "Vokal");
}

function statusLabel(status) {
  const label = ({ scheduled: "Planlagt", completed: "Gjennomført", cancelled: "Avlyst" })[status] || status;
  return translateCalendar(label);
}

function setText(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
}

function showFormError(message) {
  const box = $("lessonFormError");
  if (!box) return;
  box.textContent = message;
  box.hidden = false;
}

function clearFormError() {
  const box = $("lessonFormError");
  if (box) {
    box.textContent = "";
    box.hidden = true;
  }
}

function errorMessage(error) {
  const code = String(error?.message || "");
  if(code.includes("TEACHER_AVAILABILITY_DAY_CLOSED"))return translateCalendar("Denne dagen er markert som fridag. Endre tilgjengeligheten i innstillingene for å planlegge en time.");
  if(code.includes("TEACHER_AVAILABILITY_OUTSIDE_HOURS"))return translateCalendar("Timen ligger utenfor lærerens tilgjengelige arbeidstid.");
  if(code.includes("TEACHER_AVAILABILITY_BOOKING_NOTICE"))return translateCalendar("Denne timen må bestilles tidligere i henhold til bookingfristen i innstillingene.");
  if(code.includes("TEACHER_AVAILABILITY_BOOKING_WINDOW"))return translateCalendar("Datoen ligger utenfor perioden som er tillatt i bookinginnstillingene.");
  if(code.includes("TEACHER_AVAILABILITY_BUFFER_CONFLICT"))return translateCalendar("Det må være en pause mellom timene i henhold til bookinginnstillingene.");
  if (error?.code === "23P01" || /lessons_(teacher|student)_no_overlap|exclusion constraint/i.test(error?.message || "")) {
    return "Tidspunktet overlapper med en annen time for læreren eller eleven. Velg et annet klokkeslett.";
  }
  if(code.includes("PACKAGE_TIME_BALANCE_INSUFFICIENT")) return "Pakken har ikke nok ledig tid til å reservere denne undervisningen.";
  if(code.includes("FAIR_TIME") || code.includes("PACKAGE_TIME")) return "Kontroller at undervisningstiden er bekreftet før du fullfører timen.";
  if (code.includes("PACKAGE_BALANCE_EMPTY")) return "Denne pakken har ingen timer igjen. Opprett eller velg en ny betalt pakke.";
  if (code.includes("PACKAGE_NOT_ACTIVE_OR_PAID")) return "Pakken er ikke aktiv eller betalingen er ikke registrert.";
  if (code.includes("PACKAGE_SUBJECT_OR_DURATION_MISMATCH")) return "Fag eller varighet stemmer ikke med den valgte pakken.";
  if (code.includes("STUDENT_NOT_ACTIVE_IN_STUDIO")) return "Eleven har ikke lenger et aktivt medlemskap i dette studioet.";
  if (code.includes("ONLY_SCHEDULED_LESSONS_CAN_BE_EDITED")) return "Gjennomførte eller avlyste timer kan ikke endres.";
  if (code.includes("LESSON_NOT_SCHEDULED")) return "Timen er ikke lenger planlagt og kan ikke fullføres på nytt.";
  if (code.includes("LESSON_NOT_STARTED_YET")) return "Timen kan først registreres som gjennomført fra det planlagte starttidspunktet.";
  return error?.message || "Noe gikk galt. Prøv igjen.";
}

async function loadStudioContext() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) {
    location.replace("./account.html");
    return false;
  }
  state.session = session;

  const { data: staff, error: staffError } = await supabase
    .from("studio_members")
    .select("id, studio_id, role, status")
    .eq("user_id", session.user.id)
    .eq("status", "active")
    .in("role", ["owner", "teacher"]);
  if (staffError) throw staffError;
  if (!staff?.length) {
    location.replace("./account.html");
    return false;
  }
  state.studioId = staff[0].studio_id;

  const { data: studio, error: studioError } = await supabase
    .from("studios")
    .select("id, name, timezone, teaching_subjects, default_lesson_duration_minutes")
    .eq("id", state.studioId)
    .maybeSingle();
  if (studioError) throw studioError;
  if (!studio) throw new Error("Studioet ble ikke funnet.");
  state.studio = studio;
  state.timezone = studio.timezone || "Europe/Oslo";
  const {data:availability,error:availabilityError}=await supabase.from("teacher_availability").select("available_days,available_from,available_to,timezone,booking_notice_hours,booking_window_days,buffer_minutes").eq("studio_id",state.studioId).eq("teacher_user_id",session.user.id).maybeSingle();
  if(availabilityError)throw availabilityError;
  if(availability){state.availability={...state.availability,...availability,available_from:String(availability.available_from).slice(0,5),available_to:String(availability.available_to).slice(0,5)};state.timezone=availability.timezone||state.timezone;}

  const { data: locations, error: locationsError } = await supabase
    .from("teacher_locations")
    .select("id, name, address")
    .eq("studio_id", state.studioId)
    .order("name", { ascending: true });
  if (locationsError) throw locationsError;
  state.locations = locations || [];

  const { data: members, error: membersError } = await supabase
    .from("studio_members")
    .select("id")
    .eq("studio_id", state.studioId)
    .eq("role", "student")
    .eq("status", "active");
  if (membersError) throw membersError;

  const memberIds = (members || []).map((member) => member.id);
  if (memberIds.length) {
    const { data: students, error: studentError } = await supabase
      .from("student_profiles")
      .select("id, studio_member_id, preferred_name, email, subjects, default_lesson_duration_minutes")
      .eq("studio_id", state.studioId)
      .in("studio_member_id", memberIds)
      .order("preferred_name", { ascending: true });
    if (studentError) throw studentError;
    state.students = students || [];
  } else {
    state.students = [];
  }

  state.historicalStudents = await readPages(() => supabase.from("student_profiles").select("id, preferred_name, email, subjects, default_lesson_duration_minutes").eq("studio_id", state.studioId).order("id"));
  await loadCalendarData();
  setText("teacherActiveNavCount", String(state.students.length));
  const badge = document.querySelector(".preview-pill");
  if (badge) badge.innerHTML = "<i></i> LIVE-STUDIO";
  const sidebarFooter = document.querySelector(".sidebar-footer span:last-child");
  if (sidebarFooter) sidebarFooter.innerHTML = "TEACHER <b>·</b> LIVE";
  const footer = document.querySelector(".main-footer span:last-child");
  if (footer) footer.innerHTML = "TEACHER STUDIO <b>·</b> LIVE";
  return true;
}

async function loadCalendarData() {
  const [packages, lessons, historyResult, fairRecords] = await Promise.all([
    readPages(() => supabase.from("lesson_packages")
      .select("id, studio_id, student_profile_id, subject, duration_minutes, total_lessons, total_ms, payment_status, status, price_amount, currency, purchased_at, created_at")
      .eq("studio_id", state.studioId)
      .order("created_at", { ascending: false }).order("id")),
    readPages(() => supabase.from("lessons")
      .select("id, studio_id, student_profile_id, teacher_user_id, package_id, subject, starts_at, duration_minutes, delivery_mode, location, topic, status, cancelled_at, completed_at, created_at, fair_time_compensation")
      .eq("studio_id", state.studioId)
      .order("starts_at", { ascending: true }).order("id")),
    supabase.from("lesson_history")
      .select("id, lesson_id, student_profile_id, actor_user_id, event_type, previous_values, new_values, created_at")
      .eq("studio_id", state.studioId)
      .order("created_at", { ascending: false }).limit(120),
    readPages(() => supabase.from("lesson_time_records")
      .select("lesson_id,student_profile_id,package_id,subject,planned_ms,compensation_only,state,credit_ms,compensated_ms,actual_ms,finalized_at,source")
      .eq("studio_id",state.studioId).order("lesson_id"))
  ]);
  state.fairBalances = fairTimeBalances(fairRecords);
  state.timeRecords = fairRecords;
  if (historyResult.error) throw historyResult.error;
  state.packages = packages;
  state.lessons = lessons;
  state.history = historyResult.data || [];

  const packageIds = state.packages.map(item => item.id);
  const entries = packageIds.length ? await readInBatches(packageIds, batch => supabase
    .from("lesson_package_ledger").select("package_id,entry_type,quantity_ms")
    .eq("studio_id",state.studioId).in("package_id",batch).order("id")) : [];
  const packageTime = calculatePackageTimeBalances(state.packages,entries,state.lessons);
  state.packageBalances = packageTime.balances;
  state.packageReservations = packageTime.reservations;
}

function availabilityDay(dateKey){const [y,m,d]=dateKey.split("-").map(Number);const day=new Date(Date.UTC(y,m-1,d,12)).getUTCDay();return day===0?7:day;}
function isAvailableDay(dateKey){return (state.availability.available_days||[]).includes(availabilityDay(dateKey));}
function availabilityErrorFor(dateKey,time,duration){if(!isAvailableDay(dateKey))return translateCalendar("Denne dagen er markert som fridag. Endre tilgjengeligheten i innstillingene for å planlegge en time.");const start=Number(time.slice(0,2))*60+Number(time.slice(3,5));const end=start+Number(duration);const from=Number(state.availability.available_from.slice(0,2))*60+Number(state.availability.available_from.slice(3));const to=Number(state.availability.available_to.slice(0,2))*60+Number(state.availability.available_to.slice(3));if(start<from||end>to)return translateCalendar("Timen må starte og avsluttes innenfor lærerens tilgjengelige arbeidstid.")+" "+translateCalendar("Tilgjengelig tid:")+" "+state.availability.available_from+"–"+state.availability.available_to+".";return "";}

function lessonsFor(dateKey) {
  return state.lessons
    .filter((lesson) => {
      if (localDateKey(lesson.starts_at) !== dateKey) return false;
      return !state.selectedStudentId || lesson.student_profile_id === state.selectedStudentId;
    })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

function packageBalanceLabel(balance) {
  return balance < 0
    ? `${translateCalendar("Overtrukket")} ${formatPackageTime(-balance)}`
    : `${formatPackageTime(balance)} ${translateCalendar("igjen")}`;
}

function packageSummary(lesson) {
  const pkg = packageFor(lesson.package_id);
  if (!pkg) return translateCalendar(lesson.fair_time_compensation ? "Kompensasjon" : "Uten pakke");
  return packageBalanceLabel(balanceFor(pkg.id));
}

function eventCard(lesson, compact = false) {
  const student = studentFor(lesson.student_profile_id);
  const name = fullName(student);
  const time = localTimeValue(lesson.starts_at);
  const endDate = new Date(new Date(lesson.starts_at).getTime() + lesson.duration_minutes * 60000);
  const endTime = localTimeValue(endDate);
  const statusClass = lesson.status === "cancelled" ? "is-cancelled" : lesson.status === "completed" ? "is-completed" : "";
  const canDrag = lesson.status === "scheduled" && !compact;
  const packageText = packageSummary(lesson);
  return `<button type="button"
    class="calendar-event ${lesson.subject === "piano" ? "subject-piano" : "subject-voice"} ${statusClass}"
    data-event-id="${escapeHtml(lesson.id)}"
    ${canDrag ? `draggable="true" title="${escapeHtml(translateCalendar("Dra til en annen dato for å flytte timen"))}"` : ""}>
    <strong>${escapeHtml(name)}</strong>
    <span>${escapeHtml(time)}–${escapeHtml(endTime)}</span>
    <small>${subjectLabel(lesson.subject)} · ${lesson.duration_minutes} min · ${escapeHtml(modeLabel(lesson.delivery_mode))} ${modeIcon(lesson.delivery_mode)}</small>
    ${compact ? "" : `<em>${escapeHtml(statusLabel(lesson.status))} · ${escapeHtml(packageText)}</em>`}
  </button>`;
}

const weekdayNames = () => Array.from({ length: 7 }, (_, i) =>
  new Intl.DateTimeFormat(calendarLocale(), { weekday: "short", timeZone: state.timezone }).format(
    new Date(Date.UTC(2024, 0, 1 + i, 12))
  )
);

function renderMonth() {
  const cursorKey = localDateKey(state.cursor);
  const [year, month] = cursorKey.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1, 12));
  const offset = (first.getUTCDay() + 6) % 7;
  const start = new Date(first);
  start.setUTCDate(first.getUTCDate() - offset);
  let html = weekdayNames().map((day) => `<div class="calendar-day-name">${escapeHtml(day)}</div>`).join("");
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    const entries = lessonsFor(key);
    html += `<button type="button" class="calendar-day ${!isAvailableDay(key) ? "is-unavailable" : ""} ${key === localDateKey(new Date()) ? "is-today" : ""} ${date.getUTCMonth() !== month - 1 ? "is-muted" : ""} ${key === state.selectedDate ? "is-selected" : ""}"
      data-date="${key}">
      <span class="calendar-day-number">${date.getUTCDate()}</span>
      <span class="calendar-day-events">${entries.slice(0, 3).map((lesson) =>
        `<span class="calendar-mini-event ${lesson.subject === "piano" ? "subject-piano" : "subject-voice"} ${lesson.status === "cancelled" ? "is-cancelled" : ""} ${lesson.status === "completed" ? "is-completed" : ""}"
          ${lesson.status === "scheduled" ? 'draggable="true" data-event-id="' + escapeHtml(lesson.id) + '"' : ""}>
          ${escapeHtml(localTimeValue(lesson.starts_at))} · ${subjectLabel(lesson.subject)} · ${escapeHtml(fullName(studentFor(lesson.student_profile_id)))} ${modeIcon(lesson.delivery_mode)}
        </span>`
      ).join("")}${entries.length > 3 ? `<small>+${entries.length - 3}</small>` : ""}</span>
    </button>`;
  }
  const grid = $("teacherCalendarGrid");
  grid.className = "calendar-grid month-view";
  grid.innerHTML = html;
}

function renderWeek() {
  const first = weekStart(state.cursor);
  let html = weekdayNames().map((day, index) => {
    const date = new Date(first);
    date.setUTCDate(first.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    const entries = lessonsFor(key);
    return `<section class="calendar-week-day ${!isAvailableDay(key) ? "is-unavailable" : ""} ${key === localDateKey(new Date()) ? "is-today" : ""}" data-date="${key}">
      <div class="calendar-week-heading"><span>${escapeHtml(day)}</span><strong>${date.getUTCDate()}</strong></div>
      <div class="calendar-week-events">${entries.length ? entries.map((lesson) => eventCard(lesson)).join("") : '<p class="calendar-week-empty">—</p>'}</div>
    </section>`;
  }).join("");
  const grid = $("teacherCalendarGrid");
  grid.className = "calendar-grid week-view";
  grid.innerHTML = html;
}

function renderDay() {
  const entries = lessonsFor(state.selectedDate);
  const heading = new Intl.DateTimeFormat(calendarLocale(), {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  }).format(new Date(`${escapeHtml(state.selectedDate)}T12:00:00Z`));
  const grid = $("teacherCalendarGrid");
  grid.className = "calendar-grid day-view";
  grid.innerHTML = `<div class="calendar-day-focus ${!isAvailableDay(state.selectedDate) ? "is-unavailable" : ""}" data-date="${escapeHtml(state.selectedDate)}">
    <p class="eyebrow">${escapeHtml(heading)}</p>
    ${!isAvailableDay(state.selectedDate) ? `<div class="calendar-availability-notice" role="status">${escapeHtml(translateCalendar("Dette er en fridag i lærerens tilgjengelighet."))} <a href="./teacher-settings.html#booking">${escapeHtml(translateCalendar("Endre i innstillinger"))}</a></div>` : ""}
    ${entries.length ? entries.map((lesson) => `<div class="calendar-day-detail">${eventCard(lesson)}<p>${escapeHtml(translateCalendar(lesson.topic || "Undervisningstime"))}</p></div>`).join("") : `<p class="calendar-empty">${escapeHtml(translateCalendar("Ingen timer denne dagen."))}</p>`}
  </div>`;
}

function renderUpcoming() {
  const now = Date.now();
  const planned = state.lessons
    .filter(lesson => lesson.status === "scheduled" && Number.isFinite(Date.parse(lesson.starts_at)))
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const endAt = lesson => Date.parse(lesson.starts_at) + Number(lesson.duration_minutes) * 60000;
  const current = planned.filter(lesson => endAt(lesson) > now);
  const overdue = planned.filter(lesson => endAt(lesson) <= now).reverse();
  const renderRow = (lesson) => {
    const student = studentFor(lesson.student_profile_id);
    const pkg = packageFor(lesson.package_id);
    const balance = pkg ? balanceFor(pkg.id) : null;
    const startsAt = new Date(lesson.starts_at).getTime();
    const hasStarted = Number.isFinite(startsAt) && startsAt <= now;
    const isPast = startsAt + Number(lesson.duration_minutes) * 60000 <= now;
    const balanceLabel = pkg
      ? packageBalanceLabel(balance)
      : translateCalendar(lesson.fair_time_compensation ? "Kompensasjon" : "Uten pakke");
    const overdueLabel = isPast ? translateCalendar("Forfalt") : hasStarted ? translateCalendar("Pågår") : "";
    const disabledTitle = translateCalendar("Kan registreres fra planlagt starttid");
    return `<article class="upcoming-row ${isPast ? "is-overdue" : ""}">
      <div class="upcoming-date"><strong>${escapeHtml(formatDateTime(lesson.starts_at,{day:"numeric",month:"short"}))}</strong><span>${escapeHtml(localTimeValue(lesson.starts_at))}</span>${overdueLabel ? `<small class="upcoming-overdue-label">${escapeHtml(overdueLabel)}</small>` : ""}</div>
      <div class="upcoming-info">
        <strong>${escapeHtml(fullName(student))}</strong>
        <span class="upcoming-meta">${escapeHtml(subjectLabel(lesson.subject))} · ${lesson.duration_minutes} min · ${escapeHtml(modeLabel(lesson.delivery_mode))} · <b>${escapeHtml(balanceLabel)}</b></span>
        ${lesson.topic ? `<small>${escapeHtml(translateCalendar(lesson.topic))}</small>` : ""}
      </div>
      <div class="upcoming-action-group">
        <button type="button" data-edit-lesson="${escapeHtml(lesson.id)}">${escapeHtml(translateCalendar("Rediger"))}</button>
        <button type="button" data-complete-lesson="${escapeHtml(lesson.id)}" ${hasStarted ? "" : `disabled title="${escapeHtml(disabledTitle)}"`}>${escapeHtml(translateCalendar("Gjennomført"))}</button>
        <button type="button" data-cancel-lesson="${escapeHtml(lesson.id)}">${escapeHtml(translateCalendar("Avlys"))}</button>
      </div>
    </article>`;

  };
  $("upcomingList").innerHTML = current.length ? current.slice(0, 40).map(renderRow).join("") : `<p class="calendar-empty">${escapeHtml(translateCalendar("Ingen kommende timer planlagt."))}</p>`;
  $("overdueList").innerHTML = overdue.map(renderRow).join("");
  $("overdueCount").textContent = String(overdue.length);
  $("overduePanel").hidden = !overdue.length;

  if (state.upcomingRefreshTimer) window.clearTimeout(state.upcomingRefreshTimer);
  const nextBoundary = current.reduce((nearest, lesson) => {
    const start = Date.parse(lesson.starts_at);
    const end = endAt(lesson);
    return Math.min(nearest, start > now ? start : Infinity, end > now ? end : Infinity);
  }, Infinity);
  state.upcomingRefreshTimer = Number.isFinite(nextBoundary)
    ? window.setTimeout(renderUpcoming, Math.min(nextBoundary - now + 250, 2147483647))
    : null;
}

let historyLimit = 10;
const historyLabels = {scheduled:"Time opprettet",updated:"Time endret",rescheduled:"Time flyttet",completed:"Time gjennomført",cancelled:"Time avlyst"};
function renderHistory() {
  const host = $("lessonHistoryList");
  if (!host) return;
  const query = ($("historySearch")?.value || "").trim().toLocaleLowerCase();
  const filter = $("historyFilter")?.value || "";
  const rows = state.history.filter(entry => historyLabels[entry.event_type] && (!filter || entry.event_type === filter) && fullName(studentFor(entry.student_profile_id)).toLocaleLowerCase().includes(query));
  const paths = {scheduled:'<path d="M12 12v6m-3-3h6"/>',updated:'<path d="m9 16 6-6 2 2-6 6H9z"/>',rescheduled:'<circle cx="12" cy="15" r="4"/><path d="M12 13v2l2 1"/>',completed:'<path d="m8 15 3 3 5-6"/>',cancelled:'<path d="m9 12 6 6m0-6-6 6"/>'};
  host.innerHTML = rows.slice(0,historyLimit).map(entry => {
    const student = studentFor(entry.student_profile_id);
    const values = entry.new_values || entry.previous_values || {};
    const at = values.starts_at || entry.created_at;
    const date = formatDateTime(at,{day:"numeric",month:"short",year:"numeric"});
    const time = values.starts_at ? localTimeValue(values.starts_at) : "";
    return `<article class="lesson-history-row"><span class="lesson-history-mark" data-event="${escapeHtml(entry.event_type)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18"/>${paths[entry.event_type]}</svg></span><span><strong>${escapeHtml(historyLabels[entry.event_type])}</strong><small>${escapeHtml(fullName(student))} · ${escapeHtml(date)} ${escapeHtml(time)}</small></span></article>`;
  }).join("") || '<p class="calendar-empty">Ingen hendelser funnet.</p>';
  $("historyMore").hidden = rows.length <= historyLimit;
}
$("historySearch")?.addEventListener("input",()=>{historyLimit=10;renderHistory()});
$("historyFilter")?.addEventListener("change",()=>{historyLimit=10;renderHistory()});
$("historyMore")?.addEventListener("click",()=>{historyLimit+=10;renderHistory()});

function render() {
  const selectedDate = state.selectedDate || localDateKey(state.cursor);
  let heading = monthLabel(state.cursor);
  if (state.view === "day") {
    heading = formatDate(selectedDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  } else if (state.view === "week") {
    const start = localDateKey(weekStart(state.cursor));
    const end = addDays(start, 6);
    heading = `${formatDate(start, { day: "numeric", month: "short" })} – ${formatDate(end, { day: "numeric", month: "short", year: "numeric" })}`;
  }
  setText("calendarHeading", heading);
  if (state.view === "month") renderMonth();
  else if (state.view === "week") renderWeek();
  else renderDay();

  document.querySelectorAll("[data-view]").forEach((button) => {
    const active = button.dataset.view === state.view;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const filter = $("calendarStudentFilter");
  filter.hidden = !state.selectedStudentId;
  if (state.selectedStudentId) {
    const student = studentFor(state.selectedStudentId);
    setText("calendarStudentFilterText", `Kalender for ${fullName(student)}`);
  }
  renderUpcoming();
  renderHistory();
  window.classroomRefreshTranslations?.();
}

window.addEventListener("classroom-language-change", () => {
  render();
});

function packageAvailability(pkg, exceptLessonId = null) {
  const ownReservation = state.lessons.find(lesson => lesson.id===exceptLessonId && lesson.package_id===pkg.id);
  const ownReservationMs = ownReservation ? Number(ownReservation.duration_minutes||0)*60000 : 0;
  const reservedForOthers = Math.max(0,(state.packageReservations.get(pkg.id)||0)-ownReservationMs);
  const balance = balanceFor(pkg.id);
  return {balance,available:Math.max(0,balance-reservedForOthers)};
}

function packagesForStudent(studentId, subject, exceptLessonId = null) {
  return state.packages.filter(pkg =>
    pkg.student_profile_id===studentId && pkg.subject===subject
    && pkg.status==="active" && pkg.payment_status==="paid"
  );
}
function packagesWithAvailableTime(studentId, subject, exceptLessonId = null) {
  return packagesForStudent(studentId,subject,exceptLessonId)
    .filter(pkg=>packageAvailability(pkg,exceptLessonId).available>0);
}

function matchingPackages(studentId, subject, duration, exceptLessonId = null) {
  const requestedMs=Math.max(0,Number(duration)||0)*60000;
  return packagesForStudent(studentId,subject,exceptLessonId)
    .filter(pkg=>packageAvailability(pkg,exceptLessonId).available>=requestedMs);
}

function choosePackageDuration(pkg, studentDuration, exceptLessonId = null) {
  const availableMinutes=Math.floor(packageAvailability(pkg,exceptLessonId).available/60000/5)*5;
  const nominal=Number(pkg.duration_minutes)||Number(studentDuration)||45;
  if(availableMinutes<=0)return null;
  if(availableMinutes>=nominal)return nominal;
  if(availableMinutes>=5)return availableMinutes;
  return null;
}

function refreshPackageOptions() {
  const studentId=$("lessonStudent").value;
  const subject=$("lessonSubject").value;
  const duration=Number($("lessonDuration").value);
  const select=$("lessonPackage");
  const current=select.value;
  const list=packagesForStudent(studentId,subject,state.editingLessonId);
  const owed=Math.max(0,state.fairBalances?.get(studentId+"|"+subject)||0);
  const editingComp=state.lessons.find(l=>l.id===state.editingLessonId)?.fair_time_compensation;
  select.innerHTML='<option value="">Ingen pakke · prøvetime / uten pakke</option>'+
    list.map(pkg=>{
      const {balance,available}=packageAvailability(pkg,state.editingLessonId);
      const enough=available>=duration*60000;
      const unavailable=available<=0;
      const stateLabel=unavailable
        ? (balance>0?translateCalendar("alt reservert i kalenderen"):translateCalendar("ingen tid igjen"))
        : enough?"":translateCalendar("ikke nok til valgt varighet");
      return `<option value="${escapeHtml(pkg.id)}" ${unavailable?"disabled":""}>${pkg.total_lessons} × ${pkg.duration_minutes} min · ${formatPackageTime(balance)} ${translateCalendar("igjen")} · ${formatPackageTime(available)} ${translateCalendar("ledig")}${stateLabel?" · "+stateLabel:""}</option>`;
    }).join("");
  if(owed>0||editingComp)select.add(new Option(`${translateCalendar("Kompensasjon")} · ${fairTimeMinutes(owed)} min`,"fair-time"));

  const currentPackage=list.find(pkg=>pkg.id===current&&packageAvailability(pkg,state.editingLessonId).available>0);
  const firstFunded=list.find(pkg=>packageAvailability(pkg,state.editingLessonId).available>=duration*60000);
  const firstAvailable=list.find(pkg=>packageAvailability(pkg,state.editingLessonId).available>0);
  const preferredPackage=currentPackage||firstFunded||firstAvailable||null;
  select.value=(current==="fair-time"&&(owed>0||editingComp))?"fair-time":preferredPackage?.id||(owed>0?"fair-time":"");

  const hint=$("lessonPackageHint");
  if(!hint)return;
  if(select.value==="fair-time"){
    hint.textContent=owed>0
      ? translateCalendar("Kompensasjon:")+" "+formatPackageTime(owed)+". "+translateCalendar("Velg en varighet som ikke overstiger tiden eleven har til gode.")
      : translateCalendar("Kompensasjon uten ny betaling.");
  }else if(preferredPackage){
    const {balance,available}=packageAvailability(preferredPackage,state.editingLessonId);
    const shortfall=Math.max(0,duration*60000-available);
    const compensationNote=owed>0?" · "+formatPackageTime(owed)+" "+translateCalendar("kompensasjon til gode"):"";
    hint.textContent=(shortfall>0
      ? translateCalendar("Pakken er valgt automatisk, men har bare")+" "+formatPackageTime(available)+" "+translateCalendar("tilgjengelig. Velg kortere varighet, en annen pakke eller kompensasjon.")
      : translateCalendar("Pakke valgt automatisk:")+" "+formatPackageTime(balance)+" "+translateCalendar("igjen,")+" "+formatPackageTime(available)+" "+translateCalendar("ledig etter reservasjoner."))+compensationNote;
  }else if(owed>0){
    hint.textContent=translateCalendar("Ingen ledig pakketid for denne kombinasjonen. Eleven har")+" "+formatPackageTime(owed)+" "+translateCalendar("i utestående kompensasjon. Velg kompensasjon for å planlegge avspasering.");
  }else if(list.length){
    const totalBalance=list.reduce((sum,pkg)=>sum+packageAvailability(pkg,state.editingLessonId).balance,0);
    const totalAvailable=list.reduce((sum,pkg)=>sum+packageAvailability(pkg,state.editingLessonId).available,0);
    hint.textContent=totalAvailable<=0
      ? translateCalendar("Eleven har en aktiv, betalt pakke, men ingen tid er ledig akkurat nå. Gjenstående tid er allerede reservert i kalenderen eller brukt.")
      : translateCalendar("Aktiv pakke funnet. Tilgjengelig tid:")+" "+formatPackageTime(totalAvailable)+". "+translateCalendar("Velg en kortere varighet eller en annen pakke.");
  }else{
    hint.textContent=translateCalendar("Ingen aktiv, betalt pakke for dette faget. Du kan lagre timen uten pakke, f.eks. som prøvetime.");
  }
}

function renderStudentOptions() {
  const host = $("studentPickerOptions");
  const selectedId = $("lessonStudent").value;
  host.innerHTML = state.students.length ? state.students.map((student) => {
    const name = fullName(student);
    return `<button type="button" class="student-option" role="option" data-student-id="${escapeHtml(student.id)}">
      <span class="student-avatar">${escapeHtml(name.slice(0,1).toUpperCase())}</span>
      <span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(student.email || "")}</small></span>
      <i>${student.id === selectedId ? "✓" : ""}</i>
    </button>`;
  }).join("") : '<p class="student-picker-empty">Ingen aktive elever. Inviter en elev først.</p>';
  if (selectedId) {
    const student = studentFor(selectedId);
    setText("selectedStudentName", fullName(student));
    setText("selectedStudentMeta", student?.email || "Aktiv elev");
    setText("selectedStudentAvatar", fullName(student).slice(0,1).toUpperCase());
  } else {
    setText("selectedStudentName", "Velg elev");
    setText("selectedStudentMeta", "Velg hvem timen er for");
    setText("selectedStudentAvatar", "♫");
  }
}

function updateDurationButtons() {
  const duration=String($("lessonDuration").value);
  const host=$("durationOptions");
  host?.querySelector("[data-duration-custom]")?.remove();
  if(!["30","45","60"].includes(duration)&&Number(duration)>=5&&Number(duration)<=240&&Number(duration)%5===0){
    const custom=document.createElement("button");
    custom.type="button";
    custom.dataset.duration=duration;
    custom.dataset.durationCustom="true";
    custom.innerHTML=`${escapeHtml(duration)} <small>min</small>`;
    host?.appendChild(custom);
    custom.addEventListener("click",()=>{
      $("lessonDuration").value=duration;
      updateDurationButtons();
      refreshPackageOptions();
    });
  }
  document.querySelectorAll("[data-duration]").forEach(button=>{
    const selected=button.dataset.duration===duration;
    button.classList.toggle("is-selected",selected);
    button.setAttribute("aria-pressed",String(selected));
  });
}

function applyStudentPackageDefaults(studentId) {
  const student=studentFor(studentId);
  if(!student)return;
  let subject=$("lessonSubject").value;
  let candidates=packagesWithAvailableTime(studentId,subject);
  if(!candidates.length){
    const all=state.packages.filter(pkg=>pkg.student_profile_id===studentId&&pkg.status==="active"&&pkg.payment_status==="paid"&&packageAvailability(pkg).available>0);
    const registered=Array.isArray(student.subjects)?student.subjects:[];
    const alternate=all.find(pkg=>!registered.length||registered.includes(pkg.subject));
    if(alternate){subject=alternate.subject;$("lessonSubject").value=subject;candidates=packagesForStudent(studentId,subject);}
  }
  const packageChoice=candidates[0];
  if(packageChoice){
    const suggested=choosePackageDuration(packageChoice,student.default_lesson_duration_minutes);
    if(suggested){$("lessonDuration").value=String(suggested);updateDurationButtons();}
  }else{
    const owed=Math.max(0,state.fairBalances?.get(studentId+"|"+subject)||0);
    if(owed>0){
      const defaultDuration=Number(student.default_lesson_duration_minutes)||45;
      const compensationMinutes=Math.floor(owed/60000/5)*5;
      if(compensationMinutes>0){$("lessonDuration").value=String(Math.min(defaultDuration,compensationMinutes));updateDurationButtons();}
    }
  }
}

function renderDatePicker() {
  const current = $("lessonDate").value || state.selectedDate;
  const base = current ? new Date(`${current}T12:00:00Z`) : new Date();
  const year = state.dateCursor.getUTCFullYear();
  const month = state.dateCursor.getUTCMonth();
  $("datePickerMonth").textContent = monthLabel(new Date(Date.UTC(year, month, 1, 12)));
  const weekdays = weekdayNames();
  $("datePickerWeekdays").innerHTML = weekdays.map((name) => `<span>${escapeHtml(name)}</span>`).join("");
  const first = new Date(Date.UTC(year, month, 1, 12));
  const offset = (first.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(year, month, 1 - offset, 12));
  let cells = "";
  for (let i = 0; i < 42; i += 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + i);
    const key = date.toISOString().slice(0,10);
    const outside = date.getUTCMonth() !== month;
    const unavailable=!isAvailableDay(key);
    cells += `<button type="button" class="date-picker-day ${unavailable ? "is-unavailable" : ""} ${outside ? "is-outside" : ""} ${key === current ? "is-selected" : ""} ${key === localDateKey(new Date()) ? "is-today" : ""}" data-picker-date="${key}" ${unavailable ? `disabled title="${escapeHtml(translateCalendar("Fridag – endre tilgjengeligheten i innstillinger"))}"` : ""}>${date.getUTCDate()}</button>`;
  }
  $("datePickerGrid").innerHTML = cells;
}

function positionDatePickerPopover() {
  const trigger = $("datePickerTrigger");
  const popover = $("datePickerPopover");
  if (!trigger || !popover || popover.hidden) return;

  const margin = 12;
  const gap = 8;
  const triggerRect = trigger.getBoundingClientRect();
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const viewportWidth = window.visualViewport?.width || window.innerWidth;
  const popoverWidth = Math.min(320, viewportWidth - margin * 2);
  const availableBelow = viewportHeight - triggerRect.bottom - gap - margin;
  const availableAbove = triggerRect.top - gap - margin;
  const estimatedHeight = Math.min(popover.scrollHeight || 340, 340);
  const placeAbove = availableBelow < Math.min(estimatedHeight, 260) && availableAbove > availableBelow;
  const availableHeight = Math.max(180, (placeAbove ? availableAbove : availableBelow));

  let left = triggerRect.left;
  left = Math.max(margin, Math.min(left, viewportWidth - popoverWidth - margin));

  popover.style.position = "fixed";
  popover.style.width = `${popoverWidth}px`;
  popover.style.left = `${left}px`;
  popover.style.right = "auto";
  popover.style.top = placeAbove
    ? `${Math.max(margin, triggerRect.top - gap - Math.min(estimatedHeight, availableHeight))}px`
    : `${triggerRect.bottom + gap}px`;
  popover.style.bottom = "auto";
  popover.style.maxHeight = `${Math.max(180, Math.min(340, availableHeight))}px`;
  popover.style.overflowY = "auto";
}

function updateDatePickerValue() {
  const date = $("lessonDate").value;
  setText("datePickerValue", date ? formatDate(date, { day: "numeric", month: "long", year: "numeric" }) : "Velg dato");
  $("datePickerTrigger").classList.toggle("has-value", Boolean(date));
}

function earliestBookableTime(dateKey, now = new Date()) {
  if (dateKey !== localDateKey(now)) return 7 * 60;
  const parts = localParts(now);
  const currentMinute = Number(parts.hour) * 60 + Number(parts.minute);
  // Always require a strictly future slot; round up to the next 15-minute boundary.
  return Math.max(7 * 60, Math.floor(currentMinute / 15) * 15 + 15);
}

function renderTimeOptions() {
  const host = $("timePickerOptions");
  const dateKey = $("lessonDate").value;
  const minimum = earliestBookableTime(dateKey);
  const originalTime = state.editingOriginalStartsAt
    ? localTimeValue(state.editingOriginalStartsAt)
    : "";
  const keepOriginalForEdit = Boolean(
    state.editingLessonId &&
    dateKey === localDateKey(state.editingOriginalStartsAt) &&
    originalTime &&
    Number(originalTime.slice(0, 2)) * 60 + Number(originalTime.slice(3)) < minimum
  );
  const available = [];
  const workFrom=Number(state.availability.available_from.slice(0,2))*60+Number(state.availability.available_from.slice(3));
  const workTo=Number(state.availability.available_to.slice(0,2))*60+Number(state.availability.available_to.slice(3));
  if(isAvailableDay(dateKey))for(let minute=Math.max(minimum,workFrom);minute+Number($("lessonDuration").value||45)<=workTo;minute+=15){available.push(`${String(Math.floor(minute/60)).padStart(2,"0")}:${String(minute%60).padStart(2,"0")}`);}
  if (keepOriginalForEdit && !available.includes(originalTime)) available.unshift(originalTime);
  const current = $("lessonTime").value;
  const selected = available.includes(current) ? current : (available[0] || "");
  $("lessonTime").value = selected;
  host.innerHTML = available.length
    ? available.map(time => `<button type="button" class="time-picker-option ${time === selected ? "is-selected" : ""}" data-time="${time}">${time}<i>✓</i></button>`).join("")
    : `<p class="time-picker-empty">${escapeHtml(translateCalendar("Ingen ledige starttider igjen i dag."))}</p>`;
  setText("timePickerValue", selected || translateCalendar("Ingen ledige tider"));
  $("timePickerTrigger").disabled = available.length === 0;
}

function closeFloatingPickers() {
  $("studentPickerOptions").hidden = true;
  $("studentPicker").classList.remove("is-open");
  $("studentPickerTrigger").setAttribute("aria-expanded", "false");
  $("datePickerPopover").hidden = true;
  $("datePickerTrigger").setAttribute("aria-expanded", "false");
  if ($("datePickerWrap") && $("datePickerPopover").parentElement !== $("datePickerWrap")) {
    $("datePickerWrap").appendChild($("datePickerPopover"));
    $("datePickerPopover").style.cssText = "";
  }
  $("timePickerOptions").hidden = true;
  $("timePickerTrigger").setAttribute("aria-expanded", "false");
}

function openLessonModal(lesson = null, dateKey = state.selectedDate) {
  clearFormError();
  state.editingLessonId = lesson?.id || null;
  state.editingOriginalStartsAt = lesson?.starts_at || null;
  $("addLessonForm").reset();
  $("lessonId").value = lesson?.id || "";
  const joinRoom = $("teacherJoinLesson");
  if (joinRoom) {
    joinRoom.hidden = !(lesson?.id && lesson.status === "scheduled" && lesson.delivery_mode === "online");
    joinRoom.href = lesson?.id ? `./lesson.html?lesson_id=${encodeURIComponent(lesson.id)}` : "./lesson.html";
  }
  $("lessonModalTitle").textContent = lesson ? "Rediger time" : "Legg til time";
  $("saveLessonButton").textContent = lesson ? "Lagre endringer" : "Lagre time";

  $("lessonStudent").value = lesson?.student_profile_id || "";
  const configuredSubjects = Array.isArray(state.studio?.teaching_subjects)
    ? state.studio.teaching_subjects
    : ["voice", "piano"];
  const defaultSubject = configuredSubjects.includes("voice")
    ? "voice"
    : (configuredSubjects[0] || "voice");
  $("lessonSubject").value = lesson?.subject || defaultSubject;
  $("lessonDuration").value = String(
    lesson?.duration_minutes || state.studio?.default_lesson_duration_minutes || 45
  );
  $("lessonTopic").value = lesson?.topic || "";
  $("lessonDeliveryMode").value = lesson?.delivery_mode || "online";
  const locationSelect = $("lessonLocation");
  const savedLocations = state.locations.map(item =>
    `<option value="${escapeHtml(item.address)}">${escapeHtml(item.name)} — ${escapeHtml(item.address)}</option>`
  ).join("");
  const legacyLocation = lesson?.location && !state.locations.some(item => item.address === lesson.location)
    ? `<option value="${escapeHtml(lesson.location)}">${escapeHtml(lesson.location)} (lagret på denne timen)</option>`
    : "";
  locationSelect.innerHTML = '<option value="">Velg undervisningssted</option>' + savedLocations + legacyLocation;
  locationSelect.value = lesson?.location || "";
  $("lessonLocationField").hidden = $("lessonDeliveryMode").value !== "in_person";
  locationSelect.required = $("lessonDeliveryMode").value === "in_person";
  $("lessonDate").value = lesson ? localDateKey(lesson.starts_at) : (dateKey || localDateKey(new Date()));
  $("lessonTime").value = lesson ? localTimeValue(lesson.starts_at) : "10:00";

  renderStudentOptions();
  updateDurationButtons();
  refreshPackageOptions();
  if (lesson?.fair_time_compensation) $("lessonPackage").value = "fair-time";
  else if (lesson?.package_id) $("lessonPackage").value = lesson.package_id;
  else if (state.requestedPackageId) {
    const requestedPackage = packageFor(state.requestedPackageId);
    if (requestedPackage && requestedPackage.student_profile_id === $("lessonStudent").value) {
      $("lessonPackage").value = requestedPackage.id;
    }
    state.requestedPackageId = "";
  }
  updateDatePickerValue();
  renderTimeOptions();
  const [year, month] = $("lessonDate").value.split("-").map(Number);
  state.dateCursor = new Date(Date.UTC(year, month - 1, 1, 12));
  renderDatePicker();
  closeFloatingPickers();
  $("lessonModal").hidden = false;
  document.body.classList.add("modal-open");
}

function closeLessonModal() {
  $("lessonModal").hidden = true;
  document.body.classList.remove("modal-open");
  closeFloatingPickers();
}

function checkClientConflict(studentId, startsAt, duration, excludedId = null) {
  const start = new Date(startsAt).getTime();
  const end = start + duration * 60000;
  return state.lessons.find((lesson) => {
    if (lesson.id === excludedId || !["scheduled", "completed"].includes(lesson.status)) return false;
    if (lesson.teacher_user_id !== state.session.user.id && lesson.student_profile_id !== studentId) return false;
    const otherStart = new Date(lesson.starts_at).getTime();
    const otherEnd = otherStart + Number(lesson.duration_minutes) * 60000;
    return start < otherEnd && otherStart < end;
  });
}

async function saveLesson(event) {
  event.preventDefault();
  if (state.busy) return;
  clearFormError();

  const studentId = $("lessonStudent").value;
  const subject = $("lessonSubject").value;
  const duration = Number($("lessonDuration").value);
  const date = $("lessonDate").value;
  const time = $("lessonTime").value;
  const compensation = $("lessonPackage").value === "fair-time";
  const packageId = compensation ? null : $("lessonPackage").value || null;

  if (!studentId || !date || !time || !Number.isInteger(duration) || duration < 5 || duration > 240 || duration % 5 !== 0) {
    showFormError("Velg elev, dato, starttid og varighet.");
    return;
  }
  const availabilityError=availabilityErrorFor(date,time,duration);
  if(availabilityError){showFormError(availabilityError);return;}
  if(packageId){
    const selectedPackage=packageFor(packageId);
    const available=selectedPackage?packageAvailability(selectedPackage,state.editingLessonId).available:0;
    if(!selectedPackage||available<duration*60000){
      showFormError(translateCalendar("Den valgte pakken har ikke nok ledig tid. Velg kortere varighet eller en annen pakke."));
      return;
    }
  }
  if(compensation){
    const owed=Math.max(0,state.fairBalances?.get(studentId+"|"+subject)||0);
    if(owed<duration*60000){
      showFormError(translateCalendar("Kompensasjonstiden kan ikke være lengre enn tiden eleven har til gode.")+" "+formatPackageTime(owed)+".");
      return;
    }
  }

  let startsAt;
  try {
    startsAt = localDateTimeToUtc(date, time);
  } catch (error) {
    showFormError(error.message);
    return;
  }

  const isUnchangedExistingStart = state.editingOriginalStartsAt && new Date(startsAt).getTime() === new Date(state.editingOriginalStartsAt).getTime();
  if (new Date(startsAt).getTime() <= Date.now() && !isUnchangedExistingStart) {
    showFormError(translateCalendar("Velg en fremtidig starttid for timen."));
    renderTimeOptions();
    return;
  }

  const conflict = checkClientConflict(studentId, startsAt, duration, state.editingLessonId);
  if (conflict) {
    showFormError("Tidspunktet overlapper med en annen time for læreren eller eleven.");
    return;
  }

  if ($("lessonDeliveryMode").value === "in_person" && !$("lessonLocation").value.trim()) {
    showFormError("Velg et undervisningssted for den fysiske timen.");
    $("lessonLocation").focus();
    return;
  }

  const payload = {
    studio_id: state.studioId,
    student_profile_id: studentId,
    teacher_user_id: state.session.user.id,
    package_id: packageId,
    fair_time_compensation: compensation,
    subject,
    starts_at: startsAt,
    duration_minutes: duration,
    delivery_mode: $("lessonDeliveryMode").value,
    location: $("lessonDeliveryMode").value === "in_person" ? $("lessonLocation").value.trim() : null,
    topic: $("lessonTopic").value.trim(),
    created_by: state.session.user.id
  };

  state.busy = true;
  $("saveLessonButton").disabled = true;
  try {
    let result;
    if (state.editingLessonId) {
      const { created_by, ...updatePayload } = payload;
      result = await supabase.from("lessons")
        .update(updatePayload)
        .eq("id", state.editingLessonId)
        .eq("studio_id", state.studioId)
        .select("id")
        .single();
    } else {
      result = await supabase.from("lessons")
        .insert(payload)
        .select("id")
        .single();
    }
    if (result.error) throw result.error;
    closeLessonModal();
    state.selectedDate = date;
    state.cursor = new Date(`${date}T12:00:00Z`);
    await loadCalendarData();
    render();
  } catch (error) {
    showFormError(errorMessage(error));
  } finally {
    state.busy = false;
    $("saveLessonButton").disabled = false;
  }
}

async function updateLessonDate(lesson, dateKey) {
  if (!lesson || lesson.status !== "scheduled") return;
  const time = localTimeValue(lesson.starts_at);
  const availabilityError=availabilityErrorFor(dateKey,time,lesson.duration_minutes);
  if(availabilityError){alert(availabilityError);return;}
  let startsAt;
  try {
    startsAt = localDateTimeToUtc(dateKey, time);
  } catch (error) {
    alert(error.message);
    return;
  }
  const conflict = checkClientConflict(lesson.student_profile_id, startsAt, lesson.duration_minutes, lesson.id);
  if (conflict) {
    alert("Tidspunktet overlapper med en annen time for læreren eller eleven.");
    return;
  }
  const { error } = await supabase.from("lessons")
    .update({ starts_at: startsAt })
    .eq("id", lesson.id)
    .eq("studio_id", state.studioId);
  if (error) {
    alert(errorMessage(error));
    return;
  }
  state.selectedDate = dateKey;
  state.cursor = new Date(`${dateKey}T12:00:00Z`);
  await loadCalendarData();
  render();
}

async function cancelLesson(lesson) {
  if (!lesson || lesson.status !== "scheduled") return;
  const student = fullName(studentFor(lesson.student_profile_id));
  if (!window.confirm(`Avlyse timen med ${student}?
Ingen pakke-time trekkes fra når timen avlyses.`)) return;
  const { error } = await supabase.from("lessons")
    .update({ status: "cancelled", cancellation_reason: "Cancelled by teacher" })
    .eq("id", lesson.id)
    .eq("studio_id", state.studioId);
  if (error) {
    alert(errorMessage(error));
    return;
  }
  await loadCalendarData();
  render();
}

async function completeLesson(lesson) {
  if (!lesson || lesson.status !== "scheduled") return;
  const startsAt = new Date(lesson.starts_at).getTime();
  if (!Number.isFinite(startsAt) || startsAt > Date.now()) {
    alert("Timen kan først registreres som gjennomført fra det planlagte starttidspunktet.");
    return;
  }
  const pkg = packageFor(lesson.package_id);
  const timeRecord = state.timeRecords.find(record => record.lesson_id === lesson.id);
  const actualLabel = timeRecord?.actual_ms > 0 ? formatPackageTime(timeRecord.actual_ms) : "ikke bekreftet";
  const confirmation = pkg
    ? `Marker timen som gjennomført? Bekreftet tid: ${actualLabel}. Denne faktiske tiden trekkes fra pakken. Nåværende saldo: ${formatPackageTime(balanceFor(pkg.id))}.`
    : "Marker timen som gjennomført? Ingen pakke er knyttet til timen, så ingen pakke-saldo trekkes fra.";
  if (!window.confirm(confirmation)) return;

  const { data, error } = await supabase.rpc("complete_teacher_lesson", { p_lesson_id: lesson.id });
  if (error) {
    alert(errorMessage(error));
    return;
  }
  await loadCalendarData();
  render();
  if (data?.package_debited) {
    alert(data.overrun_ms > 0
      ? `Timen er registrert. Pakken er overtrukket med ${formatPackageTime(data.overrun_ms)}.`
      : `Timen er registrert. ${formatPackageTime(data.remaining_ms)} gjenstår i pakken.`);
  }
}

function bindDateAndTimePickers() {
  $("datePickerTrigger").addEventListener("click", () => {
    const popover = $("datePickerPopover");
    closeFloatingPickers();
    const open = popover.hidden;
    if (open) document.body.appendChild(popover);
    popover.hidden = !open;
    $("datePickerTrigger").setAttribute("aria-expanded", String(open));
    if (open) requestAnimationFrame(positionDatePickerPopover);
  });
  window.addEventListener("resize", positionDatePickerPopover, { passive: true });
  window.addEventListener("scroll", positionDatePickerPopover, { passive: true, capture: true });
  window.visualViewport?.addEventListener("resize", positionDatePickerPopover, { passive: true });
  $("datePickerPrev").addEventListener("click", () => {
    state.dateCursor = new Date(Date.UTC(state.dateCursor.getUTCFullYear(), state.dateCursor.getUTCMonth() - 1, 1, 12));
    renderDatePicker();
  });
  $("datePickerNext").addEventListener("click", () => {
    state.dateCursor = new Date(Date.UTC(state.dateCursor.getUTCFullYear(), state.dateCursor.getUTCMonth() + 1, 1, 12));
    renderDatePicker();
  });
  $("datePickerToday").addEventListener("click", () => {
    $("lessonDate").value = localDateKey(new Date());
    renderTimeOptions();
    updateDatePickerValue();
    const [year, month] = $("lessonDate").value.split("-").map(Number);
    state.dateCursor = new Date(Date.UTC(year, month - 1, 1, 12));
    renderDatePicker();
    closeFloatingPickers();
  });
  $("datePickerClear").addEventListener("click", () => {
    $("lessonDate").value = "";
    renderTimeOptions();
    updateDatePickerValue();
  });
  $("datePickerGrid").addEventListener("click", (event) => {
    const button = event.target.closest("[data-picker-date]");
    if (!button) return;
    $("lessonDate").value = button.dataset.pickerDate;
    renderTimeOptions();
    updateDatePickerValue();
    closeFloatingPickers();
    refreshPackageOptions();
  });
  $("timePickerTrigger").addEventListener("click", () => {
    renderTimeOptions();
    const menu = $("timePickerOptions");
    closeFloatingPickers();
    const open = menu.hidden;
    menu.hidden = !open;
    $("timePickerTrigger").setAttribute("aria-expanded", String(open));
  });
  $("timePickerOptions").addEventListener("click", (event) => {
    const button = event.target.closest("[data-time]");
    if (!button) return;
    $("lessonTime").value = button.dataset.time;
    setText("timePickerValue", button.dataset.time);
    $("timePickerOptions").querySelectorAll("[data-time]").forEach((node) =>
      node.classList.toggle("is-selected", node === button));
    $("timePickerOptions").hidden = true;
    $("timePickerTrigger").setAttribute("aria-expanded", "false");
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest("#datePickerWrap")) {
      $("datePickerPopover").hidden = true;
      $("datePickerTrigger").setAttribute("aria-expanded", "false");
    }
    if (!event.target.closest("#timePickerWrap")) {
      $("timePickerOptions").hidden = true;
      $("timePickerTrigger").setAttribute("aria-expanded", "false");
    }
    if (!event.target.closest("#studentPicker")) {
      $("studentPickerOptions").hidden = true;
      $("studentPicker").classList.remove("is-open");
      $("studentPickerTrigger").setAttribute("aria-expanded", "false");
    }
  });
}

function bindForm() {
  $("addLessonForm").addEventListener("submit", saveLesson);
  $("openLessonModal").addEventListener("click", () => openLessonModal());
  $("closeLessonModal").addEventListener("click", closeLessonModal);
  $("cancelLessonModal").addEventListener("click", closeLessonModal);
  $("lessonModal").querySelectorAll("[data-close-lesson-modal]").forEach((node) => node.addEventListener("click", closeLessonModal));

  $("studentPickerTrigger").addEventListener("click", () => {
    const menu = $("studentPickerOptions");
    const open = menu.hidden;
    closeFloatingPickers();
    menu.hidden = !open;
    $("studentPicker").classList.toggle("is-open", open);
    $("studentPickerTrigger").setAttribute("aria-expanded", String(open));
  });
  $("studentPickerOptions").addEventListener("click", (event) => {
    const button = event.target.closest("[data-student-id]");
    if (!button) return;
    $("lessonStudent").value = button.dataset.studentId;
    const selectedStudent = studentFor(button.dataset.studentId);
    const registeredSubjects = Array.isArray(selectedStudent?.subjects) ? selectedStudent.subjects : [];
    const currentSubject = $("lessonSubject").value;
    if (registeredSubjects.length && !registeredSubjects.includes(currentSubject)) {
      $("lessonSubject").value = registeredSubjects[0];
    }
    const studentDuration = Number(selectedStudent?.default_lesson_duration_minutes);
    if ([30, 45, 60].includes(studentDuration)) {
      $("lessonDuration").value = String(studentDuration);
      updateDurationButtons();
    }
    applyStudentPackageDefaults(button.dataset.studentId);
    renderStudentOptions();
    $("studentPickerOptions").hidden = true;
    $("studentPicker").classList.remove("is-open");
    $("studentPickerTrigger").setAttribute("aria-expanded", "false");
    refreshPackageOptions();
  });

  $("lessonDeliveryMode").addEventListener("change", () => { const physical = $("lessonDeliveryMode").value === "in_person"; $("lessonLocationField").hidden = !physical; $("lessonLocation").required = physical; });
  $("lessonSubject").addEventListener("change", refreshPackageOptions);
  $("lessonDuration").addEventListener("change", () => { updateDurationButtons(); refreshPackageOptions(); });
  document.querySelectorAll("[data-duration]").forEach((button) => button.addEventListener("click", () => {
    $("lessonDuration").value = button.dataset.duration;
    updateDurationButtons();
    refreshPackageOptions();
  }));
  bindDateAndTimePickers();
}

function bindCalendarControls() {
  $("calendarPrev").addEventListener("click", () => {
    if (state.view === "month") {
      const [year, month] = localDateKey(state.cursor).split("-").map(Number);
      state.cursor = new Date(Date.UTC(year, month - 2, 1, 12));
    } else {
      const days = state.view === "week" ? 7 : 1;
      state.cursor = new Date(`${addDays(localDateKey(state.cursor), -days)}T12:00:00Z`);
    }
    state.selectedDate = localDateKey(state.cursor);
    render();
  });
  $("calendarNext").addEventListener("click", () => {
    if (state.view === "month") {
      const [year, month] = localDateKey(state.cursor).split("-").map(Number);
      state.cursor = new Date(Date.UTC(year, month, 1, 12));
    } else {
      const days = state.view === "week" ? 7 : 1;
      state.cursor = new Date(`${addDays(localDateKey(state.cursor), days)}T12:00:00Z`);
    }
    state.selectedDate = localDateKey(state.cursor);
    render();
  });
  $("calendarToday")?.addEventListener("click", () => {
    state.selectedDate = localDateKey(new Date());
    state.cursor = new Date(`${escapeHtml(state.selectedDate)}T12:00:00Z`);
    render();
  });
  document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => {
    state.view = button.dataset.view;
    render();
  }));
  $("clearCalendarStudentFilter")?.addEventListener("click", () => {
    state.selectedStudentId = "";
    const url = new URL(location.href);
    url.searchParams.delete("student");
    url.searchParams.delete("date");
    history.replaceState({}, "", url);
    render();
  });
  const sidebar = $("teacherSidebar");
  const menu = $("teacherMobileMenu");
  menu?.addEventListener("click", () => {
    const open = sidebar.classList.toggle("is-open");
    menu.setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll("[data-teacher-nav]").forEach((link) => link.addEventListener("click", () => {
    sidebar.classList.remove("is-open");
    menu?.setAttribute("aria-expanded", "false");
  }));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeLessonModal();
      closeFloatingPickers();
      sidebar?.classList.remove("is-open");
      menu?.setAttribute("aria-expanded", "false");
    }
  });
}

function bindCalendarInteractions() {
  const grid = $("teacherCalendarGrid");
  grid.addEventListener("click", (event) => {
    const day = event.target.closest("[data-date]");
    if (day && !event.target.closest("[data-event-id]")) {
      state.selectedDate = day.dataset.date;
      state.cursor = new Date(`${escapeHtml(state.selectedDate)}T12:00:00Z`);
      state.view = "day";
      render();
      return;
    }
    const eventButton = event.target.closest("[data-event-id]");
    if (eventButton) {
      const lesson = state.lessons.find((item) => item.id === eventButton.dataset.eventId);
      if (lesson?.status === "scheduled") openLessonModal(lesson);
    }
  });

  grid.addEventListener("dragstart", (event) => {
    const target = event.target.closest("[data-event-id][draggable='true']");
    if (!target) return;
    const lesson = state.lessons.find((item) => item.id === target.dataset.eventId);
    if (!lesson || lesson.status !== "scheduled") { event.preventDefault(); return; }
    state.draggedLessonId = lesson.id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", lesson.id);
    target.classList.add("is-dragging");
  });
  grid.addEventListener("dragover", (event) => {
    if (!state.draggedLessonId) return;
    const target = event.target.closest("[data-date]");
    if (!target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    target.classList.add("is-drop-target");
  });
  grid.addEventListener("dragleave", (event) => {
    const target = event.target.closest(".is-drop-target");
    if (target && !target.contains(event.relatedTarget)) target.classList.remove("is-drop-target");
  });
  grid.addEventListener("drop", async (event) => {
    if (!state.draggedLessonId) return;
    const target = event.target.closest("[data-date]");
    if (!target) return;
    event.preventDefault();
    const lesson = state.lessons.find((item) => item.id === state.draggedLessonId);
    const newDate = target.dataset.date;
    grid.querySelectorAll(".is-dragging,.is-drop-target").forEach((node) => node.classList.remove("is-dragging","is-drop-target"));
    state.draggedLessonId = null;
    if (lesson && newDate && newDate !== localDateKey(lesson.starts_at)) await updateLessonDate(lesson, newDate);
  });
  grid.addEventListener("dragend", () => {
    state.draggedLessonId = null;
    grid.querySelectorAll(".is-dragging,.is-drop-target").forEach((node) => node.classList.remove("is-dragging","is-drop-target"));
  });

  [$("upcomingList"), $("overdueList")].forEach(host => host.addEventListener("click", async (event) => {
    const edit = event.target.closest("[data-edit-lesson]");
    if (edit) {
      const lesson = state.lessons.find((item) => item.id === edit.dataset.editLesson);
      if (lesson) openLessonModal(lesson);
      return;
    }
    const cancel = event.target.closest("[data-cancel-lesson]");
    if (cancel) {
      const lesson = state.lessons.find((item) => item.id === cancel.dataset.cancelLesson);
      if (lesson) await cancelLesson(lesson);
      return;
    }
    const complete = event.target.closest("[data-complete-lesson]");
    if (complete) {
      const lesson = state.lessons.find((item) => item.id === complete.dataset.completeLesson);
      if (lesson) await completeLesson(lesson);
    }
  }));
}

async function init() {
  try {
    const ready = await loadStudioContext();
    if (!ready) return;
    const today = localDateKey(new Date());
    state.selectedDate = today;
    state.cursor = new Date(`${today}T12:00:00Z`);
    const query = new URLSearchParams(location.search);
    const requestedDate = query.get("date");
    const requestedStudent = query.get("student");
    const requestedPackageId = query.get("package") || "";
    if (requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
      state.selectedDate = requestedDate;
      state.cursor = new Date(`${requestedDate}T12:00:00Z`);
      state.view = "day";
    }
    if (requestedStudent) {
      const byId = state.students.find((student) => student.id === requestedStudent);
      const byName = state.students.find((student) => fullName(student) === requestedStudent);
      if (byId || byName) state.selectedStudentId = (byId || byName).id;
    }
    renderStudentOptions();
    bindForm();
    bindCalendarControls();
    bindCalendarInteractions();
    render();
    document.body.dataset.teacherCalendarReady = "true";
    if (requestedPackageId) {
      const requestedPackage = packageFor(requestedPackageId);
      if (requestedPackage) {
        state.requestedPackageId = requestedPackage.id;
        state.selectedDate = localDateKey(new Date());
        openLessonModal(null, state.selectedDate);
        $("lessonStudent").value = requestedPackage.student_profile_id;
        $("lessonSubject").value = requestedPackage.subject;
        $("lessonDuration").value = String(requestedPackage.duration_minutes);
        renderStudentOptions();
        updateDurationButtons();
        refreshPackageOptions();
        $("lessonPackage").value = requestedPackage.id;
      }
    }
    const refreshCalendarAfterNetworkReturn = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        await loadCalendarData();
        render();
      } catch (error) {
        console.error("Calendar refresh after focus/network recovery failed", {
          message: error?.message || "Unknown error", code: error?.code || null
        });
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshCalendarAfterNetworkReturn();
    };
    const cleanupCalendarRecovery = event => {
      if (event.persisted) return;
      window.removeEventListener("focus", refreshCalendarAfterNetworkReturn);
      window.removeEventListener("online", refreshCalendarAfterNetworkReturn);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("pageshow", handleCalendarPageShow);
      window.removeEventListener("pagehide", cleanupCalendarRecovery);
    };
    const handleCalendarPageShow = event => {
      if (event.persisted) refreshCalendarAfterNetworkReturn();
    };
    window.addEventListener("focus", refreshCalendarAfterNetworkReturn);
    window.addEventListener("online", refreshCalendarAfterNetworkReturn);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("pageshow", handleCalendarPageShow);
    window.addEventListener("pagehide", cleanupCalendarRecovery);
  } catch (error) {
    console.error("Teacher calendar initialization failed", { message: error?.message || "Unknown error" });
    document.body.dataset.teacherCalendarReady = "error";
    const grid = $("teacherCalendarGrid");
    if (grid) grid.innerHTML = `<p class="calendar-empty">Kunne ikke laste kalenderen fra databasen: ${escapeHtml(error?.message || "Ukjent feil")}</p>`;
  }
}

init();
