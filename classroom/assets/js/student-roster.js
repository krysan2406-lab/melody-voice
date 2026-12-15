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

const editModal = $("studentProfileEditModal");
const editForm = $("studentProfileEditForm");
const editName = $("studentEditPreferredName");
const editEmail = $("studentEditEmail");
const editPhone = $("studentEditPhone");
const editParentContact = $("studentEditParentContact");
const editSubjectVoice = $("studentEditSubjectVoice");
const editSubjectPiano = $("studentEditSubjectPiano");
const editDefaultDuration = $("studentEditDefaultDuration");
const editAvatar = $("studentEditAvatar");
const editFeedback = $("studentProfileEditFeedback");
const editSaveButton = $("saveStudentProfileEdit");

let students = [];
let currentQuery = "";
let currentStudioId = null;
let studioTimezone = "Europe/Oslo";
let lessonSummary = null;
let activePackageCount = null;

// Read small, ordered pages so PostgREST's row limit does not silently truncate history.
async function readPages(makeQuery) {
  const result = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await makeQuery().range(offset, offset + size - 1);
    if (error) throw error;
    result.push(...(data || []));
    if (!data || data.length < size) return result;
  }
}

async function loadRosterSummary(studioId, activeStudents) {
  const ids = new Set(activeStudents.map(student => student.id));
  const now = new Date().toISOString();
  const [completed, upcoming, packages] = await Promise.all([
    readPages(() => supabase.from("lessons").select("id, student_profile_id").eq("studio_id", studioId).eq("status", "completed").order("id")),
    readPages(() => supabase.from("lessons").select("id, student_profile_id, starts_at").eq("studio_id", studioId).eq("status", "scheduled").gte("starts_at", now).order("starts_at").order("id")),
    readPages(() => supabase.from("lesson_packages").select("id, student_profile_id, total_lessons").eq("studio_id", studioId).eq("status", "active").eq("payment_status", "paid").order("id"))
  ]);
  const counts = new Map(), next = new Map();
  for (const lesson of completed) {
    if (ids.has(lesson.student_profile_id)) counts.set(lesson.student_profile_id, (counts.get(lesson.student_profile_id) || 0) + 1);
  }
  for (const lesson of upcoming) {
    if (ids.has(lesson.student_profile_id) && !next.has(lesson.student_profile_id)) next.set(lesson.student_profile_id, lesson.starts_at);
  }
  const active = packages.filter(pkg => ids.has(pkg.student_profile_id));
  const balances = new Map(active.map(pkg => [pkg.id, Number(pkg.total_lessons)]));
  // Chunk IN filters to avoid long request URLs.
  for (let offset = 0; offset < active.length; offset += 100) {
    const batch = active.slice(offset, offset + 100).map(pkg => pkg.id);
    const ledger = await readPages(() => supabase.from("lesson_package_ledger").select("id, package_id, entry_type, quantity").eq("studio_id", studioId).in("package_id", batch).order("id"));
    for (const entry of ledger) balances.set(entry.package_id, balances.get(entry.package_id) + (entry.entry_type === "debit" ? -Number(entry.quantity) : Number(entry.quantity)));
  }
  lessonSummary = { counts, next };
  activePackageCount = [...balances.values()].filter(balance => balance > 0).length;
}
let editingStudent = null;
let returnFocusTarget = null;

function setRosterStatus(message) {
  tbody.innerHTML = `<tr><td colspan="7"><p class="live-student-state">${escapeHtml(message)}</p></td></tr>`;
  if (emptyState) emptyState.hidden = true;
}

function renderStudentCountOdometer(value) {
  const element = $("activeStudentCount");
  if (!element) return;

  const nextValue = Math.max(0, Math.trunc(Number(value) || 0));
  const previousValue = Number(element.dataset.odometerValue ?? 0);
  element.dataset.odometerValue = String(nextValue);
  element.setAttribute("aria-label", String(nextValue));

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || nextValue === previousValue) {
    element.textContent = String(nextValue);
    return;
  }

  const nextText = String(nextValue);
  const previousText = String(previousValue).padStart(nextText.length, "0").slice(-nextText.length);
  element.innerHTML = [...nextText].map((digit, index) => {
    const start = Number(previousText[index] || 0);
    const end = Number(digit);
    const direction = nextValue >= previousValue ? 1 : -1;
    const steps = nextValue >= previousValue ? (end - start + 10) % 10 : (start - end + 10) % 10;
    const sequence = Array.from({ length: steps + 1 }, (_, step) => (start + direction * step + 10) % 10);
    return `<span class="student-count-digit" aria-hidden="true"><span class="student-count-reel" data-steps="${steps}"><span class="student-count-spacer"></span>${sequence.map((number) => `<span class="student-count-cell">${number}</span>`).join("")}</span></span>`;
  }).join("");

  const reels = [...element.querySelectorAll(".student-count-reel")];
  reels.forEach((reel) => {
    const viewport = reel.parentElement;
    const cell = reel.querySelector(".student-count-cell");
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
  reels.forEach((reel) => void reel.getBoundingClientRect());

  requestAnimationFrame(() => requestAnimationFrame(() => {
    reels.forEach((reel) => {
      reel.classList.add("is-rolling");
      const distance = (Number(reel.dataset.steps || 0) + 1) * Number(reel.dataset.rowHeight || 0);
      reel.style.transform = `translateY(-${distance}px)`;
    });
  }));
}

function setMetric(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
}

function studentName(student) {
  return student.preferred_name?.trim() || "Elev";
}

function studentSubjectTags(student) {
  const subjects = Array.isArray(student.subjects) ? student.subjects : [];
  const tags = ["voice", "piano"].filter((subject) => subjects.includes(subject));
  if (!tags.length) return '<span class="student-subject-tag">Fag ikke registrert</span>';
  return tags.map((subject) => subject === "voice"
    ? '<span class="student-subject-tag is-voice">Vokal</span>'
    : '<span class="student-subject-tag is-piano">Piano</span>'
  ).join("");
}

function render() {
  const query = currentQuery.trim().toLocaleLowerCase("no");
  const filtered = students.filter((student) => {
    const searchable = `${studentName(student)} ${student.email || ""} ${student.phone || ""} ${student.parent_contact || ""}`.toLocaleLowerCase("no");
    return searchable.includes(query);
  });

  tbody.innerHTML = filtered.map((student) => {
    const name = studentName(student);
    const initial = name.trim().charAt(0).toLocaleUpperCase("no") || "E";
    const joined = student.created_at
      ? new Date(student.created_at).toLocaleDateString("no-NO", { day: "numeric", month: "short", year: "numeric" })
      : "Dato ikke tilgjengelig";

    const completed = lessonSummary ? lessonSummary.counts.get(student.id) || 0 : "—";
    const next = lessonSummary?.next.get(student.id);
    const nextLabel = next ? new Intl.DateTimeFormat("nb-NO", {timeZone: studioTimezone, dateStyle: "short", timeStyle: "short"}).format(new Date(next)) : lessonSummary ? "Ikke planlagt" : "—";
    return `<tr>
      <td>
        <div class="student-identity">
          <i class="student-avatar">${escapeHtml(initial)}</i>
          <span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(student.email || "E-post ikke registrert")}</small></span>
        </div>
      </td>
      <td><div class="student-subject-tags">${studentSubjectTags(student)}</div></td>
      <td><span class="student-duration">${student.default_lesson_duration_minutes ? `${Number(student.default_lesson_duration_minutes)} min` : "—"}</span></td>
      <td><span class="student-progress"><strong>${completed}</strong><small>Gjennomførte timer</small></span></td>
      <td class="student-next-lesson">${escapeHtml(nextLabel)}</td>
      <td><span class="student-state active">Aktiv elev</span><small class="student-roster-joined">Ble med ${escapeHtml(joined)}</small></td>
      <td><button class="student-edit-button" type="button" data-edit-student="${escapeHtml(student.id)}" aria-label="Rediger elevprofil for ${escapeHtml(name)}">Rediger</button></td>
    </tr>`;
  }).join("");

  if (emptyState) {
    emptyState.hidden = filtered.length > 0;
    emptyState.textContent = students.length
      ? "Ingen elever samsvarer med søket."
      : "Ingen elever er knyttet til studioet ennå. Send en invitasjon for å legge til den første eleven.";
  }

  renderStudentCountOdometer(students.length);
  setMetric("completedLessonCount", lessonSummary ? String([...lessonSummary.counts.values()].reduce((sum, count) => sum + count, 0)) : "—");
  setMetric("oneLessonLeftCount", activePackageCount === null ? "—" : String(activePackageCount));
  setMetric("teacherActiveNavCount", String(students.length));
  if (countLabel) {
    countLabel.textContent = query
      ? `Viser ${filtered.length} av ${students.length} elever`
      : `Viser ${students.length} ${students.length === 1 ? "elev" : "elever"}`;
  }
  if (pageDescription) {
    pageDescription.textContent = "Aktive elevkontoer i studioet. Fag, pakker og timehistorikk vises når disse opplysningene er registrert.";
  }
}

function openStudentEditor(student, trigger) {
  if (!editModal || !editForm || !student) return;
  editingStudent = student;
  returnFocusTarget = trigger || document.activeElement;

  const name = studentName(student);
  editName.value = student.preferred_name || name;
  editEmail.value = student.email || "";
  editPhone.value = student.phone || "";
  editParentContact.value = student.parent_contact || "";
  const subjects = Array.isArray(student.subjects) ? student.subjects : [];
  if (editSubjectVoice) editSubjectVoice.checked = subjects.includes("voice");
  if (editSubjectPiano) editSubjectPiano.checked = subjects.includes("piano");
  if (editDefaultDuration) editDefaultDuration.value = student.default_lesson_duration_minutes ? String(student.default_lesson_duration_minutes) : "";
  editAvatar.textContent = name.trim().charAt(0).toLocaleUpperCase("no") || "E";
  editFeedback.textContent = "";
  editFeedback.classList.remove("is-success", "is-error");
  editSaveButton.disabled = false;
  editSaveButton.textContent = "Lagre endringer";

  editModal.hidden = false;
  document.body.classList.add("modal-open");
  requestAnimationFrame(() => editName.focus());
}

function closeStudentEditor() {
  if (!editModal || editModal.hidden) return;
  editModal.hidden = true;
  document.body.classList.remove("modal-open");
  editingStudent = null;
  if (returnFocusTarget instanceof HTMLElement) returnFocusTarget.focus();
  returnFocusTarget = null;
}

function setEditFeedback(message, state = "") {
  editFeedback.textContent = message;
  editFeedback.classList.toggle("is-success", state === "success");
  editFeedback.classList.toggle("is-error", state === "error");
}

async function saveStudentProfile(event) {
  event.preventDefault();
  if (!editingStudent || !currentStudioId || !editSaveButton) {
    setEditFeedback("Kunne ikke identifisere elevprofilen. Lukk vinduet og prøv igjen.", "error");
    return;
  }

  const preferredName = editName.value.trim();
  const phone = editPhone.value.trim();
  const parentContact = editParentContact.value.trim();
  const subjects = [
    ...(editSubjectVoice?.checked ? ["voice"] : []),
    ...(editSubjectPiano?.checked ? ["piano"] : [])
  ];
  const durationValue = editDefaultDuration?.value || "";
  const defaultLessonDuration = durationValue ? Number(durationValue) : null;

  if (!preferredName) {
    setEditFeedback("Skriv inn elevens navn.", "error");
    editName.focus();
    return;
  }
  if (preferredName.length > 120 || phone.length > 40 || parentContact.length > 160
      || (defaultLessonDuration !== null && ![30, 45, 60].includes(defaultLessonDuration))) {
    setEditFeedback("Kontroller lengden på feltene og prøv igjen.", "error");
    return;
  }

  editSaveButton.disabled = true;
  editSaveButton.textContent = "Lagrer …";
  setEditFeedback("Lagrer endringene i elevprofilen …");

  try {
    const { data: updatedProfile, error } = await supabase
      .from("student_profiles")
      .update({
        preferred_name: preferredName,
        phone: phone || null,
        parent_contact: parentContact || null,
        subjects,
        default_lesson_duration_minutes: defaultLessonDuration
      })
      .eq("id", editingStudent.id)
      .eq("studio_id", currentStudioId)
      .eq("studio_member_id", editingStudent.studio_member_id)
      .select("id, studio_member_id, preferred_name, email, phone, parent_contact, subjects, default_lesson_duration_minutes, created_at, updated_at")
      .single();

    if (error) throw error;
    if (!updatedProfile) throw new Error("Profilen ble ikke oppdatert. Kontroller tilgangen din og prøv igjen.");

    students = students.map((student) => student.id === updatedProfile.id
      ? { ...student, ...updatedProfile }
      : student);
    editingStudent = students.find((student) => student.id === updatedProfile.id) || updatedProfile;
    render();
    editAvatar.textContent = studentName(updatedProfile).trim().charAt(0).toLocaleUpperCase("no") || "E";
    setEditFeedback("Elevprofilen er oppdatert og lagret.", "success");
    editSaveButton.disabled = false;
    editSaveButton.textContent = "Lagret";
  } catch (error) {
    console.error("Could not update student profile", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    setEditFeedback(error?.message || "Kunne ikke lagre elevprofilen. Prøv igjen.", "error");
    editSaveButton.disabled = false;
    editSaveButton.textContent = "Prøv igjen";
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
    currentStudioId = studioMembership.studio_id;

    const { data: studentMemberships, error: studentMembershipError } = await supabase
      .from("studio_members")
      .select("id")
      .eq("studio_id", currentStudioId)
      .eq("role", "student")
      .eq("status", "active");

    if (studentMembershipError) throw studentMembershipError;
    const activeMemberIds = (studentMemberships || []).map((member) => member.id);

    let data = [];
    if (activeMemberIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("student_profiles")
        .select("id, preferred_name, email, phone, parent_contact, subjects, default_lesson_duration_minutes, created_at, studio_member_id")
        .eq("studio_id", currentStudioId)
        .in("studio_member_id", activeMemberIds)
        .order("created_at", { ascending: false });

      if (profileError) throw profileError;
      data = profiles || [];
    }
    students = data;
    try {
      const { data: studio, error } = await supabase.from("studios").select("timezone").eq("id", currentStudioId).maybeSingle();
      if (error) throw error;
      studioTimezone = studio?.timezone || "Europe/Oslo";
      await loadRosterSummary(currentStudioId, students);
    } catch (error) {
      console.error("Could not load roster lesson and package summary", error?.message);
    }
    render();

    const addDemoButton = $("openStudentCreate");
    if (addDemoButton) addDemoButton.hidden = true;

    const demoNote = document.querySelector(".students-demo-note");
    if (demoNote) {
      demoNote.textContent = "Elevlisten viser aktive elevkontoer, undervisningsfag og registrert timehistorikk.";
    }

    const previewPill = document.querySelector(".preview-pill");
    if (previewPill) previewPill.innerHTML = "<i></i> LIVE-STUDIO";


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

tbody?.addEventListener("click", (event) => {
  const trigger = event.target instanceof Element ? event.target.closest("[data-edit-student]") : null;
  if (!trigger) return;
  const student = students.find((item) => item.id === trigger.dataset.editStudent);
  if (!student) return;
  openStudentEditor(student, trigger);
});

editModal?.querySelectorAll("[data-close-student-profile-edit]").forEach((button) => {
  button.addEventListener("click", closeStudentEditor);
});
editForm?.addEventListener("submit", saveStudentProfile);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && editModal && !editModal.hidden) closeStudentEditor();
});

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
