import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

const tbody = $("studentsTableBody");
const searchInput = $("studentsSearch");
const globalSearchInput = $("teacherSearch");
const emptyState = $("studentsEmpty");
const countLabel = $("studentsListCount");
const pageDescription = $("studentsListDescription");

let students = [];
let currentQuery = "";

function setRosterStatus(message) {
  tbody.innerHTML = `<tr><td colspan="7"><p class="live-student-state">${escapeHtml(message)}</p></td></tr>`;
  if (emptyState) emptyState.hidden = true;
}

function setMetric(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
}

function studentName(student) {
  return student.preferred_name?.trim()
    || student.email?.split("@")[0]
    || "Elev";
}

function render() {
  const query = currentQuery.trim().toLocaleLowerCase("no");
  const filtered = students.filter((student) => {
    const searchable = `${studentName(student)} ${student.email || ""}`.toLocaleLowerCase("no");
    return searchable.includes(query);
  });

  tbody.innerHTML = filtered.map((student) => {
    const name = studentName(student);
    const initial = name.trim().charAt(0).toLocaleUpperCase("no") || "E";
    const joined = student.created_at
      ? new Date(student.created_at).toLocaleDateString("no-NO", { day: "numeric", month: "short", year: "numeric" })
      : "Dato ikke tilgjengelig";

    return `<tr>
      <td>
        <div class="student-identity">
          <i class="student-avatar">${escapeHtml(initial)}</i>
          <span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(student.email || "E-post ikke registrert")}</small></span>
        </div>
      </td>
      <td><span class="student-subject-tag">Ikke registrert</span></td>
      <td><span class="student-duration">—</span></td>
      <td><span class="student-progress"><strong>—</strong><small>Ingen historikk ennå</small></span></td>
      <td class="student-next-lesson">Ikke planlagt</td>
      <td><span class="student-state active">Aktiv elev</span><small class="student-roster-joined">Ble med ${escapeHtml(joined)}</small></td>
      <td><span class="student-row-readonly">—</span></td>
    </tr>`;
  }).join("");

  if (emptyState) {
    emptyState.hidden = filtered.length > 0;
    emptyState.textContent = students.length
      ? "Ingen elever samsvarer med søket."
      : "Ingen elever er knyttet til studioet ennå. Send en invitasjon for å legge til den første eleven.";
  }

  setMetric("activeStudentCount", String(students.length));
  setMetric("completedLessonCount", "—");
  setMetric("oneLessonLeftCount", "—");
  setMetric("teacherActiveNavCount", String(students.length).padStart(2, "0"));
  if (countLabel) {
    countLabel.textContent = query
      ? `Viser ${filtered.length} av ${students.length} elever`
      : `Viser ${students.length} ${students.length === 1 ? "elev" : "elever"}`;
  }
  if (pageDescription) {
    pageDescription.textContent = "Aktive elevkontoer i studioet. Fag, pakker og timehistorikk vises når disse opplysningene er registrert.";
  }
}

async function loadTeacherRoster() {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session?.user) {
      location.replace("./account.html");
      return;
    }

    const { data: memberships, error: membershipError } = await supabase
      .from("studio_members")
      .select("studio_id, role, status")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .in("role", ["owner", "teacher"]);

    if (membershipError) throw membershipError;
    const studioMembership = memberships?.[0];
    if (!studioMembership) {
      setRosterStatus("Denne kontoen har ikke et aktivt lærerstudio.");
      return;
    }

    const { data: studentMemberships, error: studentMembershipError } = await supabase
      .from("studio_members")
      .select("id")
      .eq("studio_id", studioMembership.studio_id)
      .eq("role", "student")
      .eq("status", "active");

    if (studentMembershipError) throw studentMembershipError;
    const activeMemberIds = (studentMemberships || []).map((member) => member.id);

    let data = [];
    if (activeMemberIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("student_profiles")
        .select("id, preferred_name, email, created_at, studio_member_id")
        .eq("studio_id", studioMembership.studio_id)
        .in("studio_member_id", activeMemberIds)
        .order("created_at", { ascending: false });

      if (profileError) throw profileError;
      data = profiles || [];
    }
    students = data;
    render();

    const addDemoButton = $("openStudentCreate");
    if (addDemoButton) addDemoButton.hidden = true;

    const demoNote = document.querySelector(".students-demo-note");
    if (demoNote) {
      demoNote.textContent = "Elevlisten viser kontoer som er knyttet til studioet via Supabase. Undervisningsfag, pakker og timehistorikk blir synlige når disse modulene er koblet til.";
    }

    const previewPill = document.querySelector(".preview-pill");
    if (previewPill) previewPill.innerHTML = "<i></i> LIVE-STUDIO";

    const tableFooter = document.querySelector(".students-list-footer > span:last-child");
    if (tableFooter) tableFooter.textContent = "LIVE · SUPABASE";

    const sidebarLabel = document.querySelector(".sidebar-footer span:last-child");
    if (sidebarLabel) sidebarLabel.innerHTML = "TEACHER <b>·</b> STUDIO";
  } catch (error) {
    console.error("Could not load live student roster", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    setRosterStatus("Kunne ikke laste den virkelige elevlisten. Oppdater siden eller prøv igjen.");
    setMetric("activeStudentCount", "—");
    setMetric("completedLessonCount", "—");
    setMetric("oneLessonLeftCount", "—");
  } finally {
    document.body.dataset.studentRosterReady = "true";
  }
}

searchInput?.addEventListener("input", () => {
  currentQuery = searchInput.value;
  if (globalSearchInput) globalSearchInput.value = currentQuery;
  render();
});

globalSearchInput?.addEventListener("input", () => {
  currentQuery = globalSearchInput.value;
  if (searchInput) searchInput.value = currentQuery;
  render();
});

loadTeacherRoster();
