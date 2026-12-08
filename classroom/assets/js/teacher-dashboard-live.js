import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function initials(name) {
  return String(name || "Elev")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("no") || "E";
}

function setText(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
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
    const name = student.preferred_name?.trim() || student.email?.split("@")[0] || "Elev";
    const email = student.email || "E-post ikke registrert";
    return `<tr class="teacher-student-row">
      <td>
        <span class="student-cell">
          <i class="student-avatar">${escapeHtml(initials(name))}</i>
          <span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(email)}</small></span>
        </span>
      </td>
      <td><span class="student-subject-tag">Ikke registrert</span></td>
      <td>—</td>
      <td><span class="lesson-balance"><b>—</b></span></td>
      <td>Ikke planlagt</td>
      <td><span class="student-status status-active">AKTIV</span></td>
    </tr>`;
  }).join("");
}

function setTodayAndWeek(timezone) {
  const now = new Date();
  const dateFormatter = new Intl.DateTimeFormat("nb-NO", {
    weekday: "long", day: "numeric", month: "long", timeZone: timezone
  });
  const formatted = dateFormatter.format(now);
  const capitalized = formatted.charAt(0).toLocaleUpperCase("nb-NO") + formatted.slice(1);
  setText("teacherWelcomeDate", capitalized.toLocaleUpperCase("nb-NO") + " · LÆREROVERSIKT");

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const localDate = new Date(Number(values.year), Number(values.month) - 1, Number(values.day));
  const dayOfWeek = (localDate.getDay() + 6) % 7;
  const monday = new Date(localDate);
  monday.setDate(localDate.getDate() - dayOfWeek);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const dayMonth = (date) => new Intl.DateTimeFormat("nb-NO", {
    day: "2-digit", month: "short", timeZone: "UTC"
  }).format(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())));
  setText("teacherWeekLabel", `${dayMonth(monday)} – ${dayMonth(sunday)} · Din undervisningsuke`);
}

function setRosterError(message) {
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

    const { data: staffMemberships, error: staffError } = await supabase
      .from("studio_members")
      .select("id, studio_id, role, status")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .in("role", ["owner", "teacher"]);

    if (staffError) throw staffError;
    const staffMembership = staffMemberships?.[0];
    if (!staffMembership) {
      location.replace("./account.html");
      return;
    }

    const { data: studio, error: studioError } = await supabase
      .from("studios")
      .select("name, timezone")
      .eq("id", staffMembership.studio_id)
      .maybeSingle();

    if (studioError) throw studioError;
    const studioName = studio?.name?.trim() || "Lærerstudio";
    setText("teacherStudioName", studioName);
    setTodayAndWeek(studio?.timezone || "Europe/Oslo");

    const { data: studentMemberships, error: studentsError } = await supabase
      .from("studio_members")
      .select("id")
      .eq("studio_id", staffMembership.studio_id)
      .eq("role", "student")
      .eq("status", "active");

    if (studentsError) throw studentsError;

    const memberIds = (studentMemberships || []).map((member) => member.id);
    let students = [];

    if (memberIds.length) {
      const { data, error } = await supabase
        .from("student_profiles")
        .select("id, studio_member_id, preferred_name, email, created_at")
        .eq("studio_id", staffMembership.studio_id)
        .in("studio_member_id", memberIds)
        .order("created_at", { ascending: false });

      if (error) throw error;
      students = Array.isArray(data) ? data : [];
    }

    renderStudentRows(students);
    setText("teacherStudentCount", String(students.length).padStart(2, "0"));
    setText("teacherActiveNavCount", String(students.length).padStart(2, "0"));
    setText("teacherStudentTableCount", `Viser ${students.length} ${students.length === 1 ? "aktiv elev" : "aktive elever"}`);

    const tableDescription = document.querySelector(".teacher-students-heading > div > p:last-child");
    if (tableDescription) {
      tableDescription.textContent = "Aktive elevkontoer i " + studioName + ". Fag, pakker og undervisning vises når disse opplysningene er registrert.";
    }

    const header = document.querySelector(".teacher-students-heading .eyebrow");
    if (header) header.textContent = "AKTIVE ELEVKONTOER";

    const pill = document.querySelector(".preview-pill");
    if (pill) pill.innerHTML = "<i></i> LIVE-STUDIO";

    const sidebarFooter = document.querySelector(".sidebar-footer span:last-child");
    if (sidebarFooter) sidebarFooter.innerHTML = "TEACHER <b>·</b> LIVE";

    setText("teacherMaterialCount", "—");
    setText("teacherMessageNavCount", "—");
    setText("teacherInboxUnreadCount", "—");

    document.body.dataset.teacherLiveReady = "true";
  } catch (error) {
    console.error("Could not load live teacher dashboard", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    setRosterError("Kunne ikke hente aktive elever fra Supabase. Kontroller tilkoblingen eller oppdater siden.");
    document.body.dataset.teacherLiveReady = "true";
  }
}

loadTeacherDashboard();
