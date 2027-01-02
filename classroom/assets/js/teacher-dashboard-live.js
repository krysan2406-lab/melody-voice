import { escapeHtml } from "./core/security.js";
import { readPages } from "./core/query-pages.js";
import { renderSharedOdometer } from "./shared-odometer.js?v=20261215-1";
import { supabase } from "./core/supabase-client.js";
import { renderTeacherAvatar } from "./teacher-profile-avatar.js";
import { createRealtimeStatusHandler } from "./core/realtime-status.js";
import { loadActivePackages, loadUpcomingLessons } from "./teacher-data.js";
import { formatPackageTime } from "./core/package-time.js?v=20261219-package-time2";

const $ = (id) => document.getElementById(id);

const activeCalendarLocale = () => {
  const language = String(window.classroomCurrentLanguage?.() || document.documentElement.lang || "no").toLowerCase().split("-")[0];
  return ({ no: "nb-NO", uk: "uk-UA", ru: "ru-RU", en: "en-GB" })[language] || "nb-NO";
};

const translateDashboard = source => window.classroomTranslateText?.(source) || source;

function lessonJoinActionLabel() {
  const language = String(window.classroomCurrentLanguage?.() || "no").toLowerCase().split("-")[0];
  if (language === "uk") return "Приєднатися";
  if (language === "ru") return "Присоединиться";
  return "Bli med";
}

function formatStudentTableCount(count) {
  const language = window.classroomCurrentLanguage?.() || "no";
  if (language === "uk") return `Активні учні: ${count}`;
  if (language === "ru") return `Активные ученики: ${count}`;
  if (language === "en") return `Active students: ${count}`;
  return `Viser ${count} ${count === 1 ? "aktiv elev" : "aktive elever"}`;
}


function initials(name) {
  return String(name || "Elev").trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part.charAt(0)).join("").toLocaleUpperCase("no") || "E";
}

function setText(id, value) {
  const node = $(id);
  if (node && node.textContent !== String(value)) node.textContent = value;
}

let welcomeTimer;
function startWelcomeClock(timezone, user, profile = null) {
  const metadata = user?.user_metadata || {};
  // Use one canonical identity source for both the greeting and the account menu.
  // The menu previously kept its static HTML fallback (Alona Krysan) after
  // Google OAuth had already supplied the signed-in teacher's actual name.
  const fullName = String(
    profile?.display_name ||
    metadata.full_name ||
    metadata.name ||
    metadata.display_name ||
    [metadata.given_name, metadata.family_name].filter(Boolean).join(" ") ||
    ""
  ).trim().replace(/\s+/g, " ");
  const name = fullName.split(/\s+/)[0] || "";
  if (fullName) {
    document.querySelectorAll("[data-teacher-name]").forEach(node => {
      if (node.textContent !== fullName) node.textContent = fullName;
    });
    renderTeacherAvatar(profile?.avatar_path || null, fullName);
  }
  let clock;
  try { clock = new Intl.DateTimeFormat(activeCalendarLocale(), {timeZone: timezone, hour:"2-digit", hourCycle:"h23"}); }
  catch { clock = new Intl.DateTimeFormat(activeCalendarLocale(), {timeZone:"Europe/Oslo", hour:"2-digit", hourCycle:"h23"}); }
  const update = () => {
    const hour = Number(clock.formatToParts(new Date()).find(part => part.type === "hour")?.value);
    const greeting = hour < 5 || hour >= 22 ? "God natt" : hour < 11 ? "God morgen" : hour < 17 ? "God dag" : "God kveld";
    setText("teacherGreeting", name ? greeting + ", " + name : greeting);
  };
  update();
  clearInterval(welcomeTimer);
  welcomeTimer = setInterval(() => { if (document.visibilityState === "visible") update(); }, 60_000);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("pagehide", event => { if (!event.persisted) { clearInterval(welcomeTimer); document.removeEventListener("visibilitychange", update); } });
}

function renderDashboardStat(element, value) { renderSharedOdometer(element, value); }

function getLocalDateKey(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function addDays(dateKey, amount) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + amount, 12)).toISOString().slice(0, 10);
}

function localDateTimeToUtc(dateKey, time, timezone) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let index = 0; index < 5; index += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const observed = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute));
    const delta = target - observed;
    if (!delta) break;
    guess += delta;
  }
  return new Date(guess).toISOString();
}

function weekRange(timezone, now = new Date()) {
  const today = getLocalDateKey(now, timezone);
  const [year, month, day] = today.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  const monday = addDays(today, -((weekday + 6) % 7));
  const nextMonday = addDays(monday, 7);
  return {
    today,
    start: localDateTimeToUtc(monday, "00:00", timezone),
    end: localDateTimeToUtc(nextMonday, "00:00", timezone),
    monday,
    sunday: addDays(monday, 6)
  };
}

function formatLocalDate(dateKey, timezone, options) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat(activeCalendarLocale(), { ...options, timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function formatLocalDateTime(value, timezone, options = { hour: "2-digit", minute: "2-digit" }) {
  return new Intl.DateTimeFormat(activeCalendarLocale(), { ...options, timeZone: timezone }).format(new Date(value));
}


function monthRange(dateKey, timezone) {
  const [year, month] = dateKey.split("-").map(Number);
  const first = `${year}-${String(month).padStart(2,"0")}-01`;
  const next = month === 12 ? `${year+1}-01-01` : `${year}-${String(month+1).padStart(2,"0")}-01`;
  return {
    start: localDateTimeToUtc(first, "00:00", timezone),
    end: localDateTimeToUtc(next, "00:00", timezone),
    first,
    next
  };
}

function shiftMonth(dateKey, amount) {
  const [year, month] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + amount, 1, 12));
  return date.toISOString().slice(0,10);
}

function monthTitle(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat(activeCalendarLocale(), { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function weekdayIndex(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay() + 6) % 7;
}

function renderTeacherCalendar(host, lessons, students, timezone, state) {
  const daysHost = $("teacherCalendarDays");
  const label = $("teacherCalendarPeriodLabel");
  const selectedLabel = $("teacherCalendarSelectedLabel");
  const selectedCount = $("teacherCalendarSelectedCount");
  const selectedHost = $("teacherCalendarSelectedLessons");
  if (!daysHost || !label || !selectedHost) return;

  const firstOfMonth = `${state.month.slice(0,7)}-01`;
  const monthStart = addDays(firstOfMonth, -weekdayIndex(firstOfMonth));
  const todayKey = getLocalDateKey(new Date(), timezone);
  const selectedKey = state.selected;
  const weekStart = addDays(selectedKey, -weekdayIndex(selectedKey));
  const visibleStart = state.view === "week" ? weekStart : monthStart;
  const visibleCount = state.view === "week" ? 7 : Math.ceil((weekdayIndex(firstOfMonth) + Number(new Date(Date.UTC(
    Number(firstOfMonth.slice(0,4)), Number(firstOfMonth.slice(5,7)), 0, 12
  )).getUTCDate())) / 7) * 7;

  // Group lessons once rather than formatting every timestamp for every calendar cell.
  const lessonsByDay = new Map();
  const dateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  for (const lesson of lessons) {
    if (lesson.status === "cancelled") continue;
    const parts = Object.fromEntries(dateFormatter.formatToParts(new Date(lesson.starts_at)).map(part => [part.type, part.value]));
    const key = `${parts.year}-${parts.month}-${parts.day}`;
    if (!lessonsByDay.has(key)) lessonsByDay.set(key, []);
    lessonsByDay.get(key).push(lesson);
  }
  const previousPeriodLabel = label.textContent;
  label.textContent = state.view === "week"
    ? `${formatLocalDate(weekStart, timezone, { day:"numeric", month:"short" })} – ${formatLocalDate(addDays(weekStart,6), timezone, { day:"numeric", month:"short", year:"numeric" })}`
    : monthTitle(firstOfMonth);

  const periodChanged = previousPeriodLabel !== label.textContent;
  if (periodChanged && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const node of [label, daysHost]) {
      node.getAnimations?.().forEach(animation => animation.cancel());
      node.animate?.([{opacity:0.55},{opacity:1}], {duration:280,easing:"cubic-bezier(.22,1,.36,1)"});
    }
  }
  daysHost.innerHTML = Array.from({length:visibleCount},(_,index)=>{
    const date=addDays(visibleStart,index);
    const dayLessons=lessonsByDay.get(date) || [];
    const outside=state.view==="month" && date.slice(0,7)!==state.month.slice(0,7);
    const classes=["teacher-calendar-day",date===selectedKey?"is-selected":"",date===todayKey?"is-today":"",outside?"is-outside":"",dayLessons.length?"has-lessons":""].filter(Boolean).join(" ");
    return `<button type="button" class="${classes}" data-calendar-date="${date}" aria-pressed="${date===selectedKey}" aria-label="${formatLocalDate(date,timezone,{weekday:"long",day:"numeric",month:"long"})}, ${dayLessons.length} timer">
      <span class="teacher-calendar-day-number">${Number(date.slice(8,10))}</span>
      <span class="teacher-calendar-day-meta">${dayLessons.length ? `<i></i><small>${dayLessons.length}</small>` : ""}</span>
    </button>`;
  }).join("");

  const dayLessons=[...(lessonsByDay.get(selectedKey) || [])]
    .sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
  selectedLabel.textContent=formatLocalDate(selectedKey,timezone,{weekday:"long",day:"numeric",month:"long"});
  selectedCount.textContent=`${dayLessons.length} ${dayLessons.length===1?"TIME":"TIMER"}`;
  if(!dayLessons.length){
    selectedHost.innerHTML='<p class="teacher-calendar-empty">Ingen undervisning registrert denne dagen.</p>';
  }else{
    selectedHost.innerHTML=dayLessons.map(lesson=>{
      const student=students.find(item=>item.id===lesson.student_profile_id);
      const start=formatLocalDateTime(lesson.starts_at,timezone);
      const end=formatLocalDateTime(new Date(new Date(lesson.starts_at).getTime()+Number(lesson.duration_minutes)*60000),timezone);
      const subject=lesson.subject==="piano"?"Piano":"Vokal";
      const href=`./teacher-calendar.html?student=${encodeURIComponent(student?.id||lesson.student_profile_id)}&date=${encodeURIComponent(selectedKey)}`;
      const canJoin = lesson.status === "scheduled" && lesson.delivery_mode === "online" && Boolean(lesson.id);
      const joinHref = canJoin ? `./lesson.html?lesson_id=${encodeURIComponent(lesson.id)}` : "";
      const joinLabel = lessonJoinActionLabel();
      const joinAriaLabel = `${joinLabel} · ${nameOf(student)}`;
      return `<article class="teacher-calendar-lesson">
        <a class="teacher-calendar-lesson-main" href="${href}">
          <time>${escapeHtml(start)}</time><span class="teacher-calendar-lesson-dot ${lesson.subject==="piano"?"is-piano":""}"></span>
          <span class="teacher-calendar-lesson-copy"><strong>${escapeHtml(nameOf(student))}</strong><small>${subject} · ${escapeHtml(lesson.topic||"Undervisningstime")}</small></span>
          <span class="teacher-calendar-lesson-duration">${escapeHtml(start)}–${escapeHtml(end)} <span class="teacher-link-arrow" aria-hidden="true">↗</span></span>
        </a>
        ${canJoin ? `<a class="teacher-calendar-join" href="${joinHref}" aria-label="${escapeHtml(joinAriaLabel)}" title="${escapeHtml(joinAriaLabel)}">${escapeHtml(joinLabel)} <span aria-hidden="true">↗</span></a>` : ""}
      </article>`;
    }).join("");
  }
}

function calendarVisibleRange(state) {
  const firstOfMonth = `${state.month.slice(0,7)}-01`;
  const [year, month] = firstOfMonth.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0, 12)).getUTCDate();
  const firstWeekday = weekdayIndex(firstOfMonth);
  const start = state.view === "week"
    ? addDays(state.selected, -weekdayIndex(state.selected))
    : addDays(firstOfMonth, -firstWeekday);
  const count = state.view === "week" ? 7 : Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  return { start, end: addDays(start, count) };
}

async function fetchLessonsBetween(studioId, startDate, endDateExclusive, timezone) {
  const start = localDateTimeToUtc(startDate, "00:00", timezone);
  const end = localDateTimeToUtc(endDateExclusive, "00:00", timezone);
  return readPages(() => supabase.from("lessons")
    .select("id, student_profile_id, subject, starts_at, duration_minutes, package_id, topic, status, delivery_mode")
    .eq("studio_id", studioId)
    .gte("starts_at", start)
    .lt("starts_at", end)
    .order("starts_at", { ascending: true })
    .order("id", { ascending: true }));
}


function nameOf(student) {
  return student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";
}

function renderStudentRows(students, packages = [], balances = new Map(), upcoming = [], timezone = "Europe/Oslo") {
  const body = $("teacherStudentsBody");
  if (!body) return;
  if (!students.length) {
    body.innerHTML = `<tr><td colspan="6"><div class="teacher-live-empty-inline">
      ${translateDashboard("Ingen aktive elevkontoer ennå. Når en invitert elev godtar invitasjonen, vises kontoen her.")}
    </div></td></tr>`;
    return;
  }
  body.innerHTML = students.map((student) => {
    const name = nameOf(student);
    const active = packages.filter(p => p.student_profile_id === student.id && p.status === "active" && p.payment_status === "paid" && (balances.get(p.id)||0)>0);
    const next = upcoming?.find(l => l.student_profile_id === student.id);
    return `<tr class="teacher-student-row">
      <td><span class="student-cell"><i class="student-avatar">${escapeHtml(initials(name))}</i>
      <span><strong>${escapeHtml(name)}</strong></span></span></td>
      <td>${["voice","piano"].filter(subject => student.subjects?.includes(subject)).map(subject => `<span class="student-subject-tag is-${subject}">${subject === "voice" ? "Vokal" : "Piano"}</span>`).join(" ") || '<span class="student-subject-tag">Ikke registrert</span>'}</td>
      <td>${active.length || "—"}</td><td><span class="lesson-balance"><b>${active.length ? formatPackageTime(active.reduce((sum,p)=>sum+(balances.get(p.id)||0),0)) : "—"}</b></span></td>
      <td>${next ? escapeHtml(new Intl.DateTimeFormat(activeCalendarLocale(),{timeZone:timezone,dateStyle:"short",timeStyle:"short"}).format(new Date(next.starts_at))) : upcoming === null ? "Kunne ikke hente" : "Ikke planlagt"}</td><td><span class="student-status status-active">AKTIV</span></td>
    </tr>`;
  }).join("");
}

function renderPackageSummary(packages, balances) {
  const host = $("teacherLivePackageSummary");
  if (!host) return;
  const active = packages.filter((pkg) => pkg.status === "active" && pkg.payment_status === "paid"
    && (balances.get(pkg.id) || 0) > 0);
  if (!active.length) {
    host.className = "teacher-live-empty teacher-live-empty-compact";
    host.innerHTML = `<span class="teacher-live-empty-mark">▤</span>
      <strong>${translateDashboard("Ingen aktive undervisningspakker")}</strong>
      <p>${translateDashboard("Opprett en pakke i pakkeoversikten for å følge saldo og gjenstående timer.")}</p>`;
    return;
  }

  const voice = active.filter((pkg) => pkg.subject === "voice");
  const piano = active.filter((pkg) => pkg.subject === "piano");
  const sum = (list) => list.reduce((total, pkg) => total + (balances.get(pkg.id) || 0), 0);
  host.className = "teacher-live-package-breakdown";
  const packageMeta = (list) => `${list.length} ${translateDashboard("aktive pakker")} · ${formatPackageTime(sum(list))} ${translateDashboard("igjen")}`;
  host.innerHTML = `
    <div class="package-breakdown-row"><span class="package-type-mark mark-30">♫</span>
      <div><strong>${translateDashboard("Vokalundervisning")}</strong><small>${packageMeta(voice)}</small></div><b>${voice.length}</b></div>
    <div class="package-breakdown-row"><span class="package-type-mark mark-45">♬</span>
      <div><strong>${translateDashboard("Pianoundervisning")}</strong><small>${packageMeta(piano)}</small></div><b>${piano.length}</b></div>
    <p class="teacher-panel-note">${translateDashboard("Saldoen beregnes fra registrerte gjennomførte timer. Planlagte timer reserveres, og trekkes først når de markeres som gjennomført.")}</p>`;
}

function showLoadError(message) {
  const body = $("teacherStudentsBody");
  if (body) body.innerHTML = `<tr><td colspan="6"><div class="teacher-live-empty-inline">${escapeHtml(message)}</div></td></tr>`;
  setText("teacherStudentCount", "—");
  setText("teacherActiveNavCount", "—");
  setText("teacherStudentTableCount", "Elevlisten kunne ikke lastes");
}

async function loadTeacherDashboard() {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session?.user) {
      location.replace("./account.html");
      return;
    }

    const { data: memberships, error: membershipError } = await supabase
      .from("studio_members")
      .select("id, studio_id, role, status")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .in("role", ["owner", "teacher"]);
    if (membershipError) throw membershipError;
    const staff = memberships?.[0];
    if (!staff) {
      location.replace("./account.html");
      return;
    }

    const { data: studio, error: studioError } = await supabase
      .from("studios")
      .select("name, timezone")
      .eq("id", staff.studio_id)
      .maybeSingle();
    if (studioError) throw studioError;
    const studioName = studio?.name?.trim() || "Lærerstudio";
    const timezone = studio?.timezone || "Europe/Oslo";
    const { data: teacherProfile, error: teacherProfileError } = await supabase
      .from("profiles")
      .select("display_name, avatar_path")
      .eq("user_id", session.user.id)
      .maybeSingle();
    if (teacherProfileError) throw teacherProfileError;
    let range = weekRange(timezone);
    startWelcomeClock(timezone, session.user, teacherProfile);

    const { data: studentMemberships, error: studentMembershipError } = await supabase
      .from("studio_members")
      .select("id")
      .eq("studio_id", staff.studio_id)
      .eq("role", "student")
      .eq("status", "active");
    if (studentMembershipError) throw studentMembershipError;
    const memberIds = (studentMemberships || []).map((member) => member.id);

    let students = [];
    if (memberIds.length) {
      const { data, error } = await supabase.from("student_profiles")
        .select("id, studio_member_id, preferred_name, email, subjects, created_at")
        .eq("studio_id", staff.studio_id)
        .in("studio_member_id", memberIds)
        .order("created_at", { ascending: false });
      if (error) throw error;
      students = data || [];
    }
    renderDashboardStat($("teacherStudentCount"), students.length);
    setText("teacherActiveNavCount", String(students.length));
    const renderStudentTableLabels = () => {
      setText("teacherStudentTableCount", formatStudentTableCount(students.length));
      const tableDescription = document.querySelector(".teacher-students-heading > div > p:last-child");
      if (tableDescription) {
        tableDescription.textContent = `${translateDashboard("Aktive elevkontoer i")} ${studioName}. ${translateDashboard("Fag, pakker og undervisning vises når disse opplysningene er registrert.")}`;
      }
      const tableHeading = document.querySelector(".teacher-students-heading .eyebrow");
      if (tableHeading) tableHeading.textContent = translateDashboard("AKTIVE ELEVKONTOER");
    };
    renderStudentTableLabels();

    const currentMonth = range.today.slice(0,7);
    const calendarState = { view: "month", month: currentMonth, selected: range.today };
    const calendarHost = $("teacherCalendarOverview");
    const initialVisibleRange = calendarVisibleRange(calendarState);

    const weekEnd = addDays(range.sunday, 1);
    const weekInsideCalendar = range.monday >= initialVisibleRange.start && weekEnd <= initialVisibleRange.end;
    const [packageData, calendarResult, separateWeek, upcoming] = await Promise.all([
      loadActivePackages(staff.studio_id),
      fetchLessonsBetween(staff.studio_id, initialVisibleRange.start, initialVisibleRange.end, timezone),
      weekInsideCalendar ? Promise.resolve(null) : fetchLessonsBetween(staff.studio_id, range.monday, weekEnd, timezone),
      loadUpcomingLessons(staff.studio_id).catch(error => {
        console.error("Could not load upcoming lessons", error?.message);
        return null;
      })
    ]);
    const { balances } = packageData;
    const activeStudentIds = new Set(students.map(s => s.id));
    const packages = packageData.packages.filter(p => activeStudentIds.has(p.student_profile_id));
    const historicalStudents = await readPages(() => supabase.from("student_profiles").select("id,preferred_name,email,subjects").eq("studio_id",staff.studio_id).order("id"));
    const weekResult = separateWeek || calendarResult.filter(lesson => {
      const date = getLocalDateKey(new Date(lesson.starts_at), timezone);
      return date >= range.monday && date < weekEnd;
    });
    let lessons = calendarResult;
    let weekLessons = (weekResult || []).filter(lesson => lesson.status !== "cancelled");
    let loadedCalendarRange = `${initialVisibleRange.start}|${initialVisibleRange.end}`;
    let calendarRefreshSequence = 0;
    let calendarRealtimeChannel = null;
    let calendarRealtimeTimer = null;
    let calendarFallbackTimer = null;

    const renderCalendar = () => renderTeacherCalendar(calendarHost, lessons, historicalStudents, timezone, calendarState);
    const renderWeekSummary = () => {
      const plannedCount = weekLessons.filter(lesson => lesson.status === "scheduled").length;
      const completedCount = weekLessons.filter(lesson => lesson.status === "completed").length;
      renderDashboardStat($("teacherWeekLessonCount"), weekLessons.length);
      setText("teacherWeekLessonMeta", `${plannedCount} ${translateDashboard("planlagt")} · ${completedCount} ${translateDashboard("gjennomført")}`);
      setText("teacherWeekLessonHint", translateDashboard("Timer i den aktive undervisningsuken."));
    };
    const setCalendarSyncState = (state, message) => {
      const node = $("teacherCalendarSyncState");
      if (!node) return;
      node.classList.remove("is-connecting", "is-live", "is-offline", "is-error");
      node.classList.add(`is-${state}`);
      const label = node.querySelector("span");
      if (label) label.textContent = message;
    };

    renderCalendar();

    async function refreshCalendarLessons({ force = false, refreshWeek = false } = {}) {
      if (refreshWeek) range = weekRange(timezone);
      const visibleRange = calendarVisibleRange(calendarState);
      const nextRangeKey = `${visibleRange.start}|${visibleRange.end}`;
      const shouldFetchCalendar = force || nextRangeKey !== loadedCalendarRange;
      const requestId = ++calendarRefreshSequence;
      const days = $("teacherCalendarDays");
      if (!shouldFetchCalendar && !refreshWeek) {
        days?.removeAttribute("aria-busy");
        renderCalendar();
        return true;
      }
      if (days) days.setAttribute("aria-busy", "true");
      try {
        const [nextLessons, nextWeekLessons] = await Promise.all([
          shouldFetchCalendar
            ? fetchLessonsBetween(staff.studio_id, visibleRange.start, visibleRange.end, timezone)
            : Promise.resolve(lessons),
          refreshWeek
            ? fetchLessonsBetween(staff.studio_id, range.monday, addDays(range.sunday, 1), timezone)
            : Promise.resolve(weekLessons)
        ]);
        if (requestId !== calendarRefreshSequence) return false;
        lessons = nextLessons;
        weekLessons = (nextWeekLessons || []).filter(lesson => lesson.status !== "cancelled");
        loadedCalendarRange = nextRangeKey;
        renderCalendar();
        renderWeekSummary();
        return true;
      } catch (error) {
        if (requestId !== calendarRefreshSequence) return;
        console.error("Could not synchronize teacher calendar with Supabase", {
          message: error?.message || "Unknown error",
          code: error?.code || null
        });
        setCalendarSyncState("error", "Kunne ikke synkronisere");
        const selected = $("teacherCalendarSelectedLessons");
        if (selected) selected.innerHTML = '<p class="teacher-calendar-empty">Kunne ikke hente oppdaterte timer. Prøv igjen.</p>';
      } finally {
        if (requestId === calendarRefreshSequence && days) days.removeAttribute("aria-busy");
      }
    }

    const refreshCurrentCalendarData = () => refreshCalendarLessons({ force: true, refreshWeek: true });
    $("teacherCalendarPrev")?.addEventListener("click", async () => {
      if (calendarState.view === "month") {
        calendarState.month = shiftMonth(calendarState.month + "-01", -1);
        calendarState.selected = calendarState.month + "-01";
      } else {
        calendarState.selected = addDays(calendarState.selected, -7);
        calendarState.month = calendarState.selected.slice(0,7);
      }
      await refreshCalendarLessons();
    });
    $("teacherCalendarNext")?.addEventListener("click", async () => {
      if (calendarState.view === "month") {
        calendarState.month = shiftMonth(calendarState.month + "-01", 1);
        calendarState.selected = calendarState.month + "-01";
      } else {
        calendarState.selected = addDays(calendarState.selected, 7);
        calendarState.month = calendarState.selected.slice(0,7);
      }
      await refreshCalendarLessons();
    });
    $("teacherCalendarToday")?.addEventListener("click", async () => {
      calendarState.selected = range.today;
      calendarState.month = range.today.slice(0,7);
      await refreshCalendarLessons();
    });
    const calendarViewSwitch = document.querySelector(".teacher-calendar-view-switch");

    async function switchCalendarView(button) {
      const nextView = button.dataset.calendarView;
      if (!nextView || nextView === calendarState.view) return;
      const content = $("teacherCalendarContent") || $("teacherCalendarDays");
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const previousHeight = content?.getBoundingClientRect().height || 0;
      calendarState.view = nextView;
      document.querySelectorAll("[data-calendar-view]").forEach(item => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      calendarViewSwitch?.classList.toggle("is-week", nextView === "week");
      // Use the same request sequence as month navigation and realtime refreshes.
      // A slower response for a previous view must never overwrite the current one.
      const refreshed = await refreshCalendarLessons();
      if (!refreshed || calendarState.view !== nextView || !content || reducedMotion || !content.animate) return;
      content.getAnimations?.().forEach(animation => animation.cancel());
      const nextHeight = content.getBoundingClientRect().height;
      content.animate([{height: `${previousHeight}px`, opacity:.75}, {height: `${nextHeight}px`, opacity:1}], {duration:420,easing:"cubic-bezier(.22,1,.36,1)"});
    }

    document.querySelectorAll("[data-calendar-view]").forEach(button => {
      button.addEventListener("click", () => switchCalendarView(button));
    });
    $("teacherCalendarDays")?.addEventListener("click", async event => {
      const button = event.target.closest("[data-calendar-date]");
      if (!button) return;
      calendarState.selected = button.dataset.calendarDate;
      const nextMonth = calendarState.selected.slice(0,7);
      calendarState.month = nextMonth;
      await refreshCalendarLessons();
    });

    // Realtime is scoped to this studio. Supabase also enforces the lessons SELECT RLS policy.
    calendarRealtimeChannel = supabase
      .channel(`teacher-calendar-lessons:${staff.studio_id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "lessons",
        filter: `studio_id=eq.${staff.studio_id}`
      }, () => {
        if (calendarRealtimeTimer) window.clearTimeout(calendarRealtimeTimer);
        calendarRealtimeTimer = window.setTimeout(() => {
          refreshCurrentCalendarData();
        }, 220);
      })
      .subscribe(createRealtimeStatusHandler({
        onConnected: () => {
          setCalendarSyncState("live", "Live · Synkronisert");
          refreshCurrentCalendarData();
        },
        onDisconnected: ({ status }) => {
          setCalendarSyncState("offline", typeof navigator !== "undefined" && navigator.onLine === false
            ? "Ingen internettforbindelse" : "Live-tilkobling avbrutt · prøver igjen");
          console.warn("Teacher dashboard calendar realtime interrupted", { status });
        }
      }));

    const handleCalendarVisibility = () => {
      if (document.visibilityState === "visible") refreshCurrentCalendarData();
    };
    const handleCalendarOffline = () => {
      setCalendarSyncState("offline", "Ingen internettforbindelse");
    };
    const handleCalendarOnline = () => {
      setCalendarSyncState("offline", "Gjenoppretter tilkoblingen …");
      refreshCurrentCalendarData();
    };
    window.addEventListener("focus", refreshCurrentCalendarData);
    window.addEventListener("offline", handleCalendarOffline);
    window.addEventListener("online", handleCalendarOnline);
    document.addEventListener("visibilitychange", handleCalendarVisibility);
    calendarFallbackTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshCurrentCalendarData();
    }, 90000);
    window.addEventListener("pagehide", event => {
      if (event.persisted) return;
      if (calendarRealtimeTimer) window.clearTimeout(calendarRealtimeTimer);
      if (calendarFallbackTimer) window.clearInterval(calendarFallbackTimer);
      if (calendarRealtimeChannel) supabase.removeChannel(calendarRealtimeChannel);
      window.removeEventListener("focus", refreshCurrentCalendarData);
      window.removeEventListener("offline", handleCalendarOffline);
      window.removeEventListener("online", handleCalendarOnline);
      document.removeEventListener("visibilitychange", handleCalendarVisibility);
    });

    const activePackages = packages.filter((pkg) => pkg.status === "active" && pkg.payment_status === "paid" && (balances.get(pkg.id) || 0) > 0);
    const endingPackages = activePackages.filter((pkg) => (balances.get(pkg.id) || 0) <= Number(pkg.duration_minutes || 0) * 60000);
    renderWeekSummary();
    renderDashboardStat($("teacherActivePackageCount"), activePackages.length);
    const activePackageBalanceMs = activePackages.reduce((total, pkg) => total + Math.max(0, Number(balances.get(pkg.id)) || 0), 0);
    renderDashboardStat($("teacherPackagesEndingCount"), endingPackages.length);
    const renderPackageSummaryMeta = () => {
      setText("teacherActivePackageMeta", `${formatPackageTime(activePackageBalanceMs)} ${translateDashboard("gjenstående")}`);
      setText("teacherPackagesEndingMeta", endingPackages.length
        ? translateDashboard("Elever bør følges opp før neste time.")
        : translateDashboard("Ingen betalte pakker med én time igjen."));
    };
    renderPackageSummaryMeta();
    const refreshDashboardLanguage = () => {
      renderCalendar();
      renderWeekSummary();
      renderPackageSummaryMeta();
      renderStudentTableLabels();
      renderPackageSummary(packages, balances);
      renderStudentRows(students, packages, balances, upcoming, timezone);
    };
    window.addEventListener("classroom-language-change", refreshDashboardLanguage);
    window.addEventListener("pagehide", () => window.removeEventListener("classroom-language-change", refreshDashboardLanguage), { once: true });
    renderPackageSummary(packages, balances);
    renderStudentRows(students, packages, balances, upcoming, timezone);

    const pill = document.querySelector(".preview-pill");
    if (pill) pill.innerHTML = "<i></i> LIVE-STUDIO";
    const sidebarFooter = document.querySelector(".sidebar-footer span:last-child");
    if (sidebarFooter) sidebarFooter.innerHTML = "TEACHER <b>·</b> LIVE";

    document.body.dataset.teacherLiveReady = "true";
  } catch (error) {
    console.error("Could not load live teacher dashboard", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    showLoadError("Kunne ikke hente data fra Supabase. Kontroller tilkoblingen eller oppdater siden.");
    document.body.dataset.teacherLiveReady = "true";
  }
}

loadTeacherDashboard();
