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

function renderTodayLessons(lessons, students, todayKey, timezone) {
  const host = $("teacherTodayLessons");
  if (!host) return;
  const current = lessons
    .filter((lesson) => getLocalDateKey(new Date(lesson.starts_at), timezone) === todayKey
      && lesson.status !== "cancelled")
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  if (!current.length) {
    host.className = "teacher-live-empty";
    host.innerHTML = `<span class="teacher-live-empty-mark">◷</span>
      <strong>Ingen undervisning registrert i dag</strong>
      <p>Når du legger inn timer i kalenderen, vises dagens avtaler her.</p>`;
    return;
  }

  host.className = "teacher-timeline teacher-live-timeline";
  host.innerHTML = current.map((lesson) => {
    const student = students.find((item) => item.id === lesson.student_profile_id);
    const name = nameOf(student);
    const startTime = formatLocalDateTime(lesson.starts_at, timezone);
    const endTime = formatLocalDateTime(
      new Date(new Date(lesson.starts_at).getTime() + Number(lesson.duration_minutes) * 60000),
      timezone
    );
    const status = lesson.status === "completed" ? "GJENNOMFØRT" :
      new Date(lesson.starts_at).getTime() < Date.now() ? "FORFALT" : "PLANLAGT";
    const subjectClass = lesson.subject === "piano" ? "lesson-lilac" : "lesson-sand";
    const date = getLocalDateKey(new Date(lesson.starts_at), timezone);
    const href = `./teacher-calendar.html?student=${encodeURIComponent(student?.id || lesson.student_profile_id)}&date=${encodeURIComponent(date)}`;
    return `<div class="teacher-time-row">
      <time>${escapeHtml(startTime)}</time><span class="timeline-line"></span>
      <a class="teacher-lesson-card ${subjectClass} teacher-lesson-card-link" href="${href}">
        <span class="lesson-time-label">${lesson.duration_minutes} MIN · ONLINE · ${status}</span>
        <strong>${escapeHtml(name)}</strong>
        <small>${lesson.subject === "piano" ? "Piano" : "Vokal"} · ${escapeHtml(lesson.topic || "Undervisningstime")}</small>
        <span class="lesson-card-action">${escapeHtml(startTime)}–${escapeHtml(endTime)} <b>↗</b></span>
      </a>
    </div>`;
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
  const today = $("teacherTodayLessons");
  if (today) {
    today.className = "teacher-live-empty";
    today.innerHTML = `<span class="teacher-live-empty-mark">!</span><strong>Kunne ikke laste oversikten</strong><p>${escapeHtml(message)}</p>`;
  }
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
    setText("teacherTodayLabel", todayLabel.toLocaleUpperCase("nb-NO"));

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
    setText("teacherStudentCount", String(students.length).padStart(2, "0"));
    setText("teacherActiveNavCount", String(students.length).padStart(2, "0"));
    setText("teacherStudentTableCount", `Viser ${students.length} ${students.length === 1 ? "aktiv elev" : "aktive elever"}`);
    const tableDescription = document.querySelector(".teacher-students-heading > div > p:last-child");
    if (tableDescription) tableDescription.textContent = `Aktive elevkontoer i ${studioName}. Fag, pakker og undervisning vises når disse opplysningene er registrert.`;
    const tableHeading = document.querySelector(".teacher-students-heading .eyebrow");
    if (tableHeading) tableHeading.textContent = "AKTIVE ELEVKONTOER";

    const [packageResult, lessonResult] = await Promise.all([
      supabase.from("lesson_packages")
        .select("id, student_profile_id, subject, total_lessons, payment_status, status")
        .eq("studio_id", staff.studio_id)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase.from("lessons")
        .select("id, student_profile_id, subject, starts_at, duration_minutes, package_id, topic, status")
        .eq("studio_id", staff.studio_id)
        .gte("starts_at", range.start)
        .lt("starts_at", range.end)
        .order("starts_at", { ascending: true })
        .limit(500)
    ]);
    if (packageResult.error) throw packageResult.error;
    if (lessonResult.error) throw lessonResult.error;
    const packages = packageResult.data || [];
    const lessons = lessonResult.data || [];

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
    const weekLessons = lessons.filter((lesson) => lesson.status !== "cancelled");
    const plannedCount = weekLessons.filter((lesson) => lesson.status === "scheduled").length;
    const completedCount = weekLessons.filter((lesson) => lesson.status === "completed").length;

    setText("teacherWeekLessonCount", String(weekLessons.length).padStart(2, "0"));
    setText("teacherWeekLessonMeta", `${plannedCount} planlagt · ${completedCount} gjennomført`);
    setText("teacherWeekLessonHint", "Timer i den aktive undervisningsuken.");
    setText("teacherActivePackageCount", String(activePackages.length).padStart(2, "0"));
    setText("teacherActivePackageMeta", `${activePackages.reduce((total, pkg) => total + (balances.get(pkg.id) || 0), 0)} gjenstående timer`);
    setText("teacherPackagesEndingCount", String(endingPackages.length).padStart(2, "0"));
    setText("teacherPackagesEndingMeta", endingPackages.length
      ? "Elever bør følges opp før neste time."
      : "Ingen betalte pakker med én time igjen.");
    renderPackageSummary(packages, balances);
    renderTodayLessons(lessons, students, range.today, timezone);

    const pill = document.querySelector(".preview-pill");
    if (pill) pill.innerHTML = "<i></i> LIVE-STUDIO";
    const sidebarFooter = document.querySelector(".sidebar-footer span:last-child");
    if (sidebarFooter) sidebarFooter.innerHTML = "TEACHER <b>·</b> LIVE";
    setText("teacherMessageNavCount", "—");
    setText("teacherInboxUnreadCount", "—");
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
