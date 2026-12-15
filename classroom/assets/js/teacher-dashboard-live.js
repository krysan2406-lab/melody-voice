import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function initials(name) {
  return String(name || "Elev").trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part.charAt(0)).join("").toLocaleUpperCase("no") || "E";
}

function setText(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
}

function renderDashboardStat(element, value) {
  if (!element) return;
  const textValue = String(value ?? "");
  if (textValue.trim() === "" || !Number.isSafeInteger(Number(textValue))) {
    element.textContent = textValue;
    element.removeAttribute("aria-label");
    return;
  }

  const nextValue = Math.max(0, Math.trunc(Number(textValue)));
  const previousValue = Number(element.dataset.odometerValue ?? 0);
  element.dataset.odometerValue = String(nextValue);
  element.setAttribute("aria-label", String(nextValue));

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || nextValue === previousValue) {
    element.textContent = String(nextValue);
    return;
  }

  const nextText = String(nextValue);
  const previousText = String(previousValue).padStart(nextText.length, "0").slice(-nextText.length);
  const reels = [...nextText].map((digit, index) => {
    const start = Number(previousText[index] || 0);
    const end = Number(digit);
    const steps = nextValue >= previousValue ? (end - start + 10) % 10 : (start - end + 10) % 10;
    const sequence = Array.from({ length: steps + 1 }, (_, step) =>
      (start + (nextValue >= previousValue ? step : -step) + 10) % 10
    );
    return `<span class="dashboard-stat-digit" aria-hidden="true"><span class="dashboard-stat-reel" data-steps="${steps}"><span class="dashboard-stat-spacer"></span>${sequence.map((number) => `<span class="dashboard-stat-cell">${number}</span>`).join("")}</span></span>`;
  });
  element.innerHTML = reels.join("");

  const rollingReels = [...element.querySelectorAll(".dashboard-stat-reel")];
  rollingReels.forEach((reel) => {
    const viewport = reel.parentElement;
    const cell = reel.querySelector(".dashboard-stat-cell");
    const rowHeight = cell?.getBoundingClientRect().height || parseFloat(getComputedStyle(element).fontSize);
    viewport.style.height = `${rowHeight}px`;
    reel.querySelectorAll(":scope > span").forEach((row) => {
      row.style.height = `${rowHeight}px`;
      row.style.minHeight = `${rowHeight}px`;
      row.style.lineHeight = `${rowHeight}px`;
    });
    reel.dataset.rowHeight = String(rowHeight);
    reel.style.transform = "translateY(0)";
  });
  rollingReels.forEach((reel) => void reel.getBoundingClientRect());

  requestAnimationFrame(() => requestAnimationFrame(() => {
    rollingReels.forEach((reel) => {
      reel.classList.add("is-rolling");
      const distance = (Number(reel.dataset.steps || 0) + 1) * Number(reel.dataset.rowHeight || 0);
      reel.style.transform = `translateY(-${distance}px)`;
    });
  }));
}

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
  return new Intl.DateTimeFormat("nb-NO", { ...options, timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function formatLocalDateTime(value, timezone, options = { hour: "2-digit", minute: "2-digit" }) {
  return new Intl.DateTimeFormat("nb-NO", { ...options, timeZone: timezone }).format(new Date(value));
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
  return new Intl.DateTimeFormat("nb-NO", { month: "long", year: "numeric", timeZone: "UTC" })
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

  label.textContent = state.view === "week"
    ? `${formatLocalDate(weekStart, timezone, { day:"numeric", month:"short" })} – ${formatLocalDate(addDays(weekStart,6), timezone, { day:"numeric", month:"short", year:"numeric" })}`
    : monthTitle(firstOfMonth);

  daysHost.innerHTML = Array.from({length:visibleCount},(_,index)=>{
    const date=addDays(visibleStart,index);
    const dayLessons=lessons.filter(lesson=>getLocalDateKey(new Date(lesson.starts_at),timezone)===date && lesson.status!=="cancelled");
    const outside=state.view==="month" && date.slice(0,7)!==state.month.slice(0,7);
    const classes=["teacher-calendar-day",date===selectedKey?"is-selected":"",date===todayKey?"is-today":"",outside?"is-outside":"",dayLessons.length?"has-lessons":""].filter(Boolean).join(" ");
    return `<button type="button" class="${classes}" data-calendar-date="${date}" aria-pressed="${date===selectedKey}" aria-label="${formatLocalDate(date,timezone,{weekday:"long",day:"numeric",month:"long"})}, ${dayLessons.length} timer">
      <span class="teacher-calendar-day-number">${Number(date.slice(8,10))}</span>
      <span class="teacher-calendar-day-meta">${dayLessons.length ? `<i></i><small>${dayLessons.length}</small>` : ""}</span>
    </button>`;
  }).join("");

  const dayLessons=lessons.filter(lesson=>getLocalDateKey(new Date(lesson.starts_at),timezone)===selectedKey && lesson.status!=="cancelled")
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
      return `<a class="teacher-calendar-lesson" href="${href}">
        <time>${escapeHtml(start)}</time><span class="teacher-calendar-lesson-dot ${lesson.subject==="piano"?"is-piano":""}"></span>
        <span class="teacher-calendar-lesson-copy"><strong>${escapeHtml(nameOf(student))}</strong><small>${subject} · ${escapeHtml(lesson.topic||"Undervisningstime")}</small></span>
        <span class="teacher-calendar-lesson-duration">${escapeHtml(start)}–${escapeHtml(end)} ↗</span>
      </a>`;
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
  const pageSize = 500;
  const lessons = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("lessons")
      .select("id, student_profile_id, subject, starts_at, duration_minutes, package_id, topic, status")
      .eq("studio_id", studioId)
      .gte("starts_at", start)
      .lt("starts_at", end)
      .order("starts_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    lessons.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return lessons;
}


function nameOf(student) {
  return student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";
}

function renderStudentRows(students) {
  const body = $("teacherStudentsBody");
  if (!body) return;
  if (!students.length) {
    body.innerHTML = `<tr><td colspan="6"><div class="teacher-live-empty-inline">
      Ingen aktive elevkontoer ennå. Når en invitert elev godtar invitasjonen, vises kontoen her.
    </div></td></tr>`;
    return;
  }
  body.innerHTML = students.map((student) => {
    const name = nameOf(student);
    return `<tr class="teacher-student-row">
      <td><span class="student-cell"><i class="student-avatar">${escapeHtml(initials(name))}</i>
      <span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(student.email || "E-post ikke registrert")}</small></span></span></td>
      <td><span class="student-subject-tag">Ikke registrert</span></td>
      <td>—</td><td><span class="lesson-balance"><b>—</b></span></td>
      <td>Ikke planlagt</td><td><span class="student-status status-active">AKTIV</span></td>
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
      <strong>Ingen aktive undervisningspakker</strong>
      <p>Opprett en pakke i pakkeoversikten for å følge saldo og gjenstående timer.</p>`;
    return;
  }

  const voice = active.filter((pkg) => pkg.subject === "voice");
  const piano = active.filter((pkg) => pkg.subject === "piano");
  const sum = (list) => list.reduce((total, pkg) => total + (balances.get(pkg.id) || 0), 0);
  host.className = "teacher-live-package-breakdown";
  host.innerHTML = `
    <div class="package-breakdown-row"><span class="package-type-mark mark-30">♫</span>
      <div><strong>Vokalundervisning</strong><small>${voice.length} aktive pakker · ${sum(voice)} timer igjen</small></div><b>${voice.length}</b></div>
    <div class="package-breakdown-row"><span class="package-type-mark mark-45">♬</span>
      <div><strong>Pianoundervisning</strong><small>${piano.length} aktive pakker · ${sum(piano)} timer igjen</small></div><b>${piano.length}</b></div>
    <p class="teacher-panel-note">Saldoen beregnes fra registrerte gjennomførte timer. Planlagte timer reserveres, og trekkes først når de markeres som gjennomført.</p>`;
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
    const range = weekRange(timezone);
    setText("teacherStudioName", studioName);
    setText("teacherWeekLabel", `${formatLocalDate(range.monday, timezone, { day: "2-digit", month: "short" })} – ${formatLocalDate(range.sunday, timezone, { day: "2-digit", month: "short" })} · Din undervisningsuke`);
    const todayLabel = formatLocalDate(range.today, timezone, { weekday: "long", day: "numeric", month: "long" });
    setText("teacherWelcomeDate", todayLabel.toLocaleUpperCase("nb-NO") + " · LÆREROVERSIKT");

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
        .select("id, studio_member_id, preferred_name, email, created_at")
        .eq("studio_id", staff.studio_id)
        .in("studio_member_id", memberIds)
        .order("created_at", { ascending: false });
      if (error) throw error;
      students = data || [];
    }
    renderStudentRows(students);
    renderDashboardStat($("teacherStudentCount"), students.length);
    setText("teacherActiveNavCount", String(students.length));
    setText("teacherStudentTableCount", `Viser ${students.length} ${students.length === 1 ? "aktiv elev" : "aktive elever"}`);
    const tableDescription = document.querySelector(".teacher-students-heading > div > p:last-child");
    if (tableDescription) tableDescription.textContent = `Aktive elevkontoer i ${studioName}. Fag, pakker og undervisning vises når disse opplysningene er registrert.`;
    const tableHeading = document.querySelector(".teacher-students-heading .eyebrow");
    if (tableHeading) tableHeading.textContent = "AKTIVE ELEVKONTOER";

    const currentMonth = range.today.slice(0,7);
    const calendarState = { view: "month", month: currentMonth, selected: range.today };
    const calendarHost = $("teacherCalendarOverview");
    const initialVisibleRange = calendarVisibleRange(calendarState);

    const [packageResult, calendarResult, weekResult] = await Promise.all([
      supabase.from("lesson_packages")
        .select("id, student_profile_id, subject, total_lessons, payment_status, status")
        .eq("studio_id", staff.studio_id)
        .order("created_at", { ascending: false })
        .limit(500),
      fetchLessonsBetween(staff.studio_id, initialVisibleRange.start, initialVisibleRange.end, timezone),
      fetchLessonsBetween(staff.studio_id, range.monday, addDays(range.sunday, 1), timezone)
    ]);
    if (packageResult.error) throw packageResult.error;
    const packages = packageResult.data || [];
    let lessons = calendarResult;
    let weekLessons = (weekResult || []).filter(lesson => lesson.status !== "cancelled");
    let loadedCalendarRange = `${initialVisibleRange.start}|${initialVisibleRange.end}`;
    let calendarRefreshSequence = 0;
    let calendarRealtimeChannel = null;
    let calendarRealtimeTimer = null;
    let calendarFallbackTimer = null;

    const renderCalendar = () => renderTeacherCalendar(calendarHost, lessons, students, timezone, calendarState);
    const renderWeekSummary = () => {
      const plannedCount = weekLessons.filter(lesson => lesson.status === "scheduled").length;
      const completedCount = weekLessons.filter(lesson => lesson.status === "completed").length;
      renderDashboardStat($("teacherWeekLessonCount"), weekLessons.length);
      setText("teacherWeekLessonMeta", `${plannedCount} planlagt · ${completedCount} gjennomført`);
      setText("teacherWeekLessonHint", "Timer i den aktive undervisningsuken.");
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
      const visibleRange = calendarVisibleRange(calendarState);
      const nextRangeKey = `${visibleRange.start}|${visibleRange.end}`;
      const shouldFetchCalendar = force || nextRangeKey !== loadedCalendarRange;
      if (!shouldFetchCalendar && !refreshWeek) {
        renderCalendar();
        return;
      }

      const requestId = ++calendarRefreshSequence;
      const days = $("teacherCalendarDays");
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
        if (requestId !== calendarRefreshSequence) return;
        lessons = nextLessons;
        weekLessons = (nextWeekLessons || []).filter(lesson => lesson.status !== "cancelled");
        loadedCalendarRange = nextRangeKey;
        renderCalendar();
        renderWeekSummary();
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

      const nextState = { ...calendarState, view: nextView };
      const nextRange = calendarVisibleRange(nextState);
      const nextRangeKey = `${nextRange.start}|${nextRange.end}`;
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const content = $("teacherCalendarContent") || $("teacherCalendarDays");
      let nextLessons = lessons;

      // Fetch the target range before changing the visible calendar, avoiding an empty flash.
      if (nextRangeKey !== loadedCalendarRange) {
        try {
          nextLessons = await fetchLessonsBetween(
            staff.studio_id,
            nextRange.start,
            nextRange.end,
            timezone
          );
        } catch (error) {
          console.error("Could not load selected calendar view", {
            message: error?.message || "Unknown error",
            code: error?.code || null
          });
          setCalendarSyncState("error", "Kunne ikke laste visningen");
          return;
        }
      }

      const previousHeight = content?.getBoundingClientRect().height || 0;
      if (content && !reducedMotion && typeof content.animate === "function") {
        content.style.height = `${previousHeight}px`;
        content.style.overflow = "hidden";
      }

      calendarState.view = nextView;
      lessons = nextLessons;
      loadedCalendarRange = nextRangeKey;
      document.querySelectorAll("[data-calendar-view]").forEach(item => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      calendarViewSwitch?.classList.toggle("is-week", nextView === "week");

      renderCalendar();

      if (content && !reducedMotion && typeof content.animate === "function") {
        const nextHeight = content.scrollHeight;
        const heightAnimation = content.animate(
          [{ height: `${previousHeight}px` }, { height: `${nextHeight}px` }],
          { duration: 420, easing: "cubic-bezier(.22,1,.36,1)" }
        );
        const fadeAnimation = content.animate(
          [
            { opacity: .68, transform: "translateY(5px)" },
            { opacity: 1, transform: "translateY(0)" }
          ],
          { duration: 300, easing: "cubic-bezier(.22,1,.36,1)" }
        );
        await Promise.all([
          heightAnimation.finished.catch(() => {}),
          fadeAnimation.finished.catch(() => {})
        ]);
        content.style.height = "";
        content.style.overflow = "";
      }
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
      .subscribe(status => {
        if (status === "SUBSCRIBED") {
          setCalendarSyncState("live", "Live · Synkronisert");
          refreshCurrentCalendarData();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setCalendarSyncState("offline", "Live-tilkobling avbrutt");
        }
      });

    const handleCalendarVisibility = () => {
      if (document.visibilityState === "visible") refreshCurrentCalendarData();
    };
    window.addEventListener("focus", refreshCurrentCalendarData);
    document.addEventListener("visibilitychange", handleCalendarVisibility);
    calendarFallbackTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshCurrentCalendarData();
    }, 90000);
    window.addEventListener("pagehide", () => {
      if (calendarRealtimeTimer) window.clearTimeout(calendarRealtimeTimer);
      if (calendarFallbackTimer) window.clearInterval(calendarFallbackTimer);
      if (calendarRealtimeChannel) supabase.removeChannel(calendarRealtimeChannel);
      window.removeEventListener("focus", refreshCurrentCalendarData);
      document.removeEventListener("visibilitychange", handleCalendarVisibility);
    }, { once: true });

    const packageIds = packages.map((pkg) => pkg.id);
    const balances = new Map();
    if (packageIds.length) {
      const { data: ledger, error } = await supabase.from("lesson_package_ledger")
        .select("package_id, entry_type, quantity")
        .eq("studio_id", staff.studio_id)
        .in("package_id", packageIds);
      if (error) throw error;
      for (const entry of ledger || []) {
        balances.set(entry.package_id, (balances.get(entry.package_id) || 0)
          + (entry.entry_type === "debit" ? -Number(entry.quantity) : Number(entry.quantity)));
      }
    }
    for (const pkg of packages) balances.set(pkg.id, Number(pkg.total_lessons) + (balances.get(pkg.id) || 0));

    const activePackages = packages.filter((pkg) => pkg.status === "active" && pkg.payment_status === "paid" && (balances.get(pkg.id) || 0) > 0);
    const endingPackages = activePackages.filter((pkg) => balances.get(pkg.id) === 1);
    renderWeekSummary();
    renderDashboardStat($("teacherActivePackageCount"), activePackages.length);
    setText("teacherActivePackageMeta", `${activePackages.reduce((total, pkg) => total + (balances.get(pkg.id) || 0), 0)} gjenstående timer`);
    renderDashboardStat($("teacherPackagesEndingCount"), endingPackages.length);
    setText("teacherPackagesEndingMeta", endingPackages.length
      ? "Elever bør følges opp før neste time."
      : "Ingen betalte pakker med én time igjen.");
    renderPackageSummary(packages, balances);

    const pill = document.querySelector(".preview-pill");
    if (pill) pill.innerHTML = "<i></i> LIVE-STUDIO";
    const sidebarFooter = document.querySelector(".sidebar-footer span:last-child");
    if (sidebarFooter) sidebarFooter.innerHTML = "TEACHER <b>·</b> LIVE";
    setText("teacherMaterialCount", "—");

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
