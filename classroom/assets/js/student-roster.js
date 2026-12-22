import { escapeHtml } from "./core/security.js";
import { supabase } from "./core/supabase-client.js";
import { readPages, loadUpcomingLessons, loadActivePackages } from "./teacher-data.js";
import { fairTimeCompletedCounts } from "./core/fair-time.js?v=20261219-roster-time1";
import { formatPackageTime } from "./core/package-time.js?v=20261220-minute-only2";
import { createQueuedRefresh, bindRefreshLifecycle } from "./core/refresh-lifecycle.js";

const $ = (id) => document.getElementById(id);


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
let rosterView = 'active';
let editingStudent = null;
let returnFocusTarget = null;
const activeStudents = () => students.filter(s => s.membershipStatus === 'active');
const archivedStudents = () => students.filter(s => !!s.archived_at);
let currentQuery = "";
let currentStudioId = null;
let studioTimezone = "Europe/Oslo";
let lessonSummary = null;
let packageSummary = new Map();
let activePackageCount = null;
let rosterSummaryRefresh = null;
let rosterRealtimeChannel = null;

async function loadRosterSummary(studioId, activeStudents) {
  const ids = new Set(activeStudents.map(student => student.id));
  if (!ids.size) {
    lessonSummary = { counts: new Map(), next: new Map() };
    packageSummary = new Map();
    activePackageCount = 0;
    return;
  }
  const [timeRecords, upcoming, packageData] = await Promise.all([
    readPages(() => supabase.from("lesson_time_records")
      .select("lesson_id, student_profile_id, actual_ms, finalized_at, state, source")
      .eq("studio_id", studioId).order("lesson_id")),
    loadUpcomingLessons(studioId),
    loadActivePackages(studioId)
  ]);
  const counts = fairTimeCompletedCounts(timeRecords, ids), next = new Map();
  for (const lesson of upcoming) {
    if (ids.has(lesson.student_profile_id) && !next.has(lesson.student_profile_id)) next.set(lesson.student_profile_id, lesson.starts_at);
  }
  lessonSummary = { counts, next };
  packageSummary = new Map();
  for (const pkg of packageData.packages) {
    if (!ids.has(pkg.student_profile_id)) continue;
    const list = packageSummary.get(pkg.student_profile_id) || [];
    list.push({ subject: pkg.subject, balance: packageData.balances.get(pkg.id) || 0,
      available: packageData.available.get(pkg.id) || 0, reserved: packageData.reservations.get(pkg.id) || 0 });
    packageSummary.set(pkg.student_profile_id, list);
  }
  activePackageCount = [...packageData.balances.values()].filter(value => value > 0).length;
}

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
  const visible = rosterView === 'archive' ? archivedStudents() : activeStudents();
  const filtered = visible.filter((student) => {
    const searchable = `${studentName(student)} ${student.email || ""} ${student.phone || ""} ${student.parent_contact || ""}`.toLocaleLowerCase("no");
    return searchable.includes(query);
  });

  tbody.innerHTML = filtered.map((student) => {
    const name = studentName(student);
    const initial = name.trim().charAt(0).toLocaleUpperCase("no") || "E";
    const joined = student.created_at
      ? new Date(student.created_at).toLocaleDateString(window.classroomLocale?.() || "nb-NO", { timeZone: studioTimezone, day: "numeric", month: "short", year: "numeric" })
      : "Dato ikke tilgjengelig";

    const completed = lessonSummary ? lessonSummary.counts.get(student.id) || 0 : "—";
    const next = lessonSummary?.next.get(student.id);
    const nextLabel = student.archived_at ? "—" : next ? new Intl.DateTimeFormat(window.classroomLocale?.() || "nb-NO", {timeZone: studioTimezone, dateStyle: "short", timeStyle: "short"}).format(new Date(next)) : lessonSummary ? "Ikke planlagt" : "—";
    const translateRosterText = (value) => window.classroomTranslateText?.(value) || value;
    const packageTime = (milliseconds) => formatPackageTime(milliseconds, window.classroomLocale?.());
    return `<tr>
      <td>
        <div class="student-identity">
          <i class="student-avatar">${escapeHtml(initial)}</i>
          <span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(student.email || "E-post ikke registrert")}</small></span>
        </div>
      </td>
      <td><div class="student-subject-tags">${studentSubjectTags(student)}</div></td>
      <td><div class="student-package-summary">${(packageSummary.get(student.id) || []).length ? (packageSummary.get(student.id) || []).map(pkg => `<span class="student-package-line"><strong>${pkg.subject === "piano" ? "Piano" : "Vokal"}</strong><small>${pkg.balance < 0 ? `${escapeHtml(translateRosterText("Overtrukket"))} ${escapeHtml(packageTime(-pkg.balance))}` : `${escapeHtml(packageTime(pkg.balance))} ${escapeHtml(translateRosterText("igjen"))}`}${pkg.reserved ? ` · ${escapeHtml(packageTime(pkg.reserved))} ${escapeHtml(translateRosterText("planlagt"))}` : ""}</small></span>`).join("") : `<span class="student-duration">Ingen aktiv pakke</span>`}</div></td>
      <td><span class="student-progress"><strong>${completed}</strong><small>Gjennomførte timer</small></span></td>
      <td class="student-next-lesson">${escapeHtml(nextLabel)}</td>
      <td>${student.archived_at ? `<span class="student-state archived">Arkivert</span><small class="student-roster-joined">${escapeHtml(new Intl.DateTimeFormat(window.classroomLocale?.() || "nb-NO",{timeZone:studioTimezone,dateStyle:"medium"}).format(new Date(student.archived_at)))}</small>` : `<span class="student-state active">Aktiv elev</span><small class="student-roster-joined">${escapeHtml(window.classroomTranslateText?.("Ble med") || "Ble med")} ${escapeHtml(joined)}</small>`}</td>
      <td><div class="student-roster-actions">${student.archived_at ? `<button class="student-edit-button" type="button" data-archive-student="${escapeHtml(student.id)}">Gjenopprett</button>` : `<button class="student-edit-button" type="button" data-edit-student="${escapeHtml(student.id)}">Rediger</button><button class="student-edit-button student-archive-button" type="button" data-archive-student="${escapeHtml(student.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/></svg><span>Arkiver</span></button>`}</div></td>
    </tr>`;
  }).join("");

  if (emptyState) {
    emptyState.hidden = filtered.length > 0;
    emptyState.textContent = visible.length
      ? "Ingen elever samsvarer med søket."
      : rosterView === "archive" ? "Ingen arkiverte elever." : "Ingen aktive elever.";
  }

  renderStudentCountOdometer(activeStudents().length);
  setMetric("activeRosterCount", String(activeStudents().length));
  setMetric("archivedRosterCount", String(archivedStudents().length));
  document.querySelectorAll("[data-roster-view]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.rosterView === rosterView)));
  setMetric("completedLessonCount", lessonSummary ? String(activeStudents().reduce((sum, student) => sum + (lessonSummary.counts.get(student.id) || 0), 0)) : "—");
  setMetric("oneLessonLeftCount", activePackageCount === null ? "—" : String(activePackageCount));
  setMetric("teacherActiveNavCount", String(activeStudents().length));
  if (countLabel) {
    const countTemplate = query ? "Viser {count} av {total} elever" : (visible.length === 1 ? "Viser {count} elev" : "Viser {count} elever");
    countLabel.textContent = (window.classroomTranslateText?.(countTemplate) || countTemplate)
      .replace("{count}", String(filtered.length))
      .replace("{total}", String(visible.length));
  }
  if (pageDescription) {
    pageDescription.textContent = rosterView === "archive" ? "Arkiverte elevkontoer. Historikk og betalinger er bevart." : "Aktive elevkontoer i studioet. Fag, pakker og timehistorikk vises når disse opplysningene er registrert.";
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

function setupRosterRealtime() {
  if (!currentStudioId || rosterRealtimeChannel) return;
  rosterSummaryRefresh = createQueuedRefresh(async () => {
    await loadRosterSummary(currentStudioId, activeStudents());
    render();
  });
  rosterRealtimeChannel = supabase.channel(`teacher-roster-time:${currentStudioId}`)
    .on("postgres_changes", {
      event: "*", schema: "public", table: "lessons",
      filter: `studio_id=eq.${currentStudioId}`
    }, () => { void rosterSummaryRefresh().catch(error => console.warn("Could not refresh roster lessons", error?.message || error)); })
    .subscribe(status => {
      if (status === "SUBSCRIBED") {
        void rosterSummaryRefresh().catch(error => console.warn("Could not load latest roster time", error?.message || error));
      }
    });
  bindRefreshLifecycle(supabase, rosterRealtimeChannel, rosterSummaryRefresh);
  // lesson_time_records is not currently in supabase_realtime publication.
  // Keep the roster fresh while visible until database publication is enabled.
  const fallbackRefresh = window.setInterval(() => {
    if (document.visibilityState === "visible") {
      void rosterSummaryRefresh().catch(error => console.warn("Could not poll confirmed lesson time", error?.message || error));
    }
  }, 15000);
  window.addEventListener("pagehide", event => {
    if (!event.persisted) window.clearInterval(fallbackRefresh);
  }, { once: true });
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
      .select("id, status, archived_at")
      .eq("studio_id", currentStudioId)
      .eq("role", "student")
      .in("status", ["active","suspended"]);

    if (studentMembershipError) throw studentMembershipError;
    const memberMap = new Map((studentMemberships || []).filter(m => m.status === "active" || m.archived_at).map(m => [m.id,m]));
    const activeMemberIds = [...memberMap.keys()];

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
    students = data.map(s => ({ ...s, membershipStatus: memberMap.get(s.studio_member_id)?.status, archived_at: memberMap.get(s.studio_member_id)?.archived_at }));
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
  const archiveTrigger = event.target instanceof Element ? event.target.closest("[data-archive-student]") : null;
  if (archiveTrigger) { const student = students.find(s => s.id === archiveTrigger.dataset.archiveStudent); if(student) openArchive(student, archiveTrigger); return; }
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


const dialog = $("studentArchiveDialog");
const archiveConfirm = $("studentArchiveConfirm");
const archiveAck = $("studentArchiveAck");
let archiveTarget = null, archivePreview = null, archiveBusy = false, archiveVersion = 0;
function archiveMessage(id, text) { const n=$(id); n.textContent=text; n.hidden=!text; }
function updateArchiveConfirm() {
  archiveConfirm.disabled = archiveBusy || !archivePreview || (!archiveTarget?.archived_at && (archivePreview.scheduled > 0 || (archivePreview.unused_paid > 0 && !archiveAck.checked)));
}
function showArchiveCounts(info) {
  const restoring = Boolean(archiveTarget.archived_at);
  $("studentArchiveWarnings").hidden = restoring || !(info.scheduled || info.unused_paid);
  for (const [key,count] of [["Scheduled",info.scheduled],["Future",info.future],["Unused",info.unused_paid]]) {
    $("studentArchive"+key).hidden = restoring || !count;
    $("studentArchive"+key+"Count").textContent = String(count);
  }
  $("studentArchiveAcknowledge").hidden = restoring || !info.unused_paid;
}
async function openArchive(student, trigger) {
  archiveTarget=student; archivePreview=null; archiveBusy=false; archiveAck.checked=false;
  const version=++archiveVersion, restoring=Boolean(student.archived_at);
  $("studentArchiveTitle").textContent=restoring?"Gjenopprett elev":"Arkiver elev";
  $("studentArchiveName").textContent=studentName(student);
  $("studentArchiveDescription").textContent=restoring?"Eleven får tilgang til Classroom igjen med samme profil og historikk.":"Eleven mister tilgang til Classroom. Historikk, materiell og betalinger beholdes.";
  archiveConfirm.textContent=restoring?"Gjenopprett elev":"Arkiver elev";
  $("studentArchiveWarnings").hidden=true;
  archiveMessage("studentArchiveError","Kontrollerer timer og betalinger …");
  updateArchiveConfirm(); dialog.showModal(); $("studentArchiveCancel").focus();
  try {
    const {data,error}=await supabase.rpc("manage_student_archive",{p_student_id:student.id,p_action:"inspect"});
    if(error)throw error;
    if(version!==archiveVersion||!dialog.open)return;
    archivePreview=data; showArchiveCounts(data); archiveMessage("studentArchiveError","");
  }catch(error){if(version===archiveVersion&&dialog.open)archiveMessage("studentArchiveError","Kunne ikke kontrollere elevstatus. Prøv igjen.");}
  finally {if(version===archiveVersion&&dialog.open)updateArchiveConfirm();}
}
function closeArchive(){if(!archiveBusy&&dialog.open)dialog.close();}
$("studentArchiveCancel")?.addEventListener("click",closeArchive);
dialog?.addEventListener("cancel",event=>{if(archiveBusy)event.preventDefault();});
dialog?.addEventListener("close",()=>{archiveVersion++;archiveTarget=null;archivePreview=null;});
archiveAck?.addEventListener("change",updateArchiveConfirm);
archiveConfirm?.addEventListener("click",async()=>{
  if(archiveConfirm.disabled||!archiveTarget)return;
  const target=archiveTarget, restoring=Boolean(target.archived_at);
  archiveBusy=true; updateArchiveConfirm(); $("studentArchiveCancel").disabled=true;
  archiveMessage("studentArchiveError","Lagrer …");
  try {
    const {error}=await supabase.rpc("manage_student_archive",{p_student_id:target.id,p_action:restoring?"restore":"archive",p_ack_unused:archiveAck.checked});
    if(error)throw error;
    archiveBusy=false;dialog.close();
    archiveMessage("studentArchiveFeedback",restoring?"Eleven er gjenopprettet.":"Eleven er arkivert. Historikk og betalinger er bevart.");
    await loadTeacherRoster();
    document.querySelector('[data-roster-view][aria-pressed="true"]')?.focus();
  }catch(error){
    archiveMessage("studentArchiveError",error?.message==="ARCHIVE_SCHEDULED_LESSONS"?"Uavklarte timer må registreres eller avlyses før arkivering.":error?.message==="ARCHIVE_UNUSED_LESSONS"?"Ubrukte betalte timer må bekreftes. Lukk og prøv igjen.":"Kunne ikke endre elevstatus. Prøv igjen.");
    archivePreview=null;
  }finally{archiveBusy=false;$("studentArchiveCancel").disabled=false;updateArchiveConfirm();}
});
document.querySelectorAll("[data-roster-view]").forEach(button=>button.addEventListener("click",()=>{rosterView=button.dataset.rosterView;render();}));
loadTeacherRoster().then(setupRosterRealtime);

window.addEventListener("classroom-language-change",()=>{if(currentStudioId&&lessonSummary!==null)render()});
