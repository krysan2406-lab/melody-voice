import { supabase } from "./core/supabase-client.js?v=20261209-2";
import {
  createMaterialId, makeMaterialStoragePath, inspectMaterialFile,
  uploadMaterialFile, downloadMaterialFile, removeMaterialFile,
  formatMaterialSize, materialTypeLabel, materialIcon, explainMaterialError
} from "./classroom-materials-common.js";

const $ = (id) => document.getElementById(id);
const state = {
  user: null, studioId: null, students: [], materials: [], assignments: [],
  selectedStudentId: "", selectedFile: null, channel: null, loading: false
};

const CATEGORIES = {
  voice: ["Pust og støtte", "Vokalteknikk", "Resonans og klang", "Intonasjon", "Artikulasjon og diksjon", "Oppvarming", "Repertoar og sanger", "Musikkteori", "Øvingsplan", "Lydopptak"],
  piano: ["Noter og partiturer", "Fingerteknikk", "Skalaer og akkorder", "Rytme", "Gehørtrening", "Repertoar og stykker", "Musikkteori", "Øvingsplan", "Pedal og uttrykk", "Lyd- og videoeksempler"]
};
const TYPE_MAP = {
  pdf: "document", audio: "audio", video: "video", sheet: "sheet_music",
  link: "link", exercise: "exercise", midi: "midi"
};
const ACCEPT = ".pdf,.doc,.docx,.odt,.rtf,.txt,.md,.ppt,.pptx,.xls,.xlsx,.csv,.mp3,.wav,.m4a,.aac,.ogg,.oga,.flac,.aiff,.aif,.opus,.mp4,.mov,.m4v,.webm,.png,.jpg,.jpeg,.webp,.heic,.svg,.musicxml,.xml,.mxl,.mscz,.mscx,.sib,.mus,.musx,.ly,.abc,.gp,.gp3,.gp4,.gp5,.gp6,.gp7,.gp8,.mid,.midi,.zip,.rar,.7z";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function studentName(student) {
  return student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";
}
function setFeedback(message, isError = false) {
  const node = $("materialFeedback");
  if (!node) return;
  node.textContent = message;
  node.dataset.state = isError ? "error" : "success";
}
function fileDisplay(file) {
  state.selectedFile = file || null;
  const preview = $("materialFilePreview");
  if (!preview) return;
  preview.hidden = !file;
  preview.textContent = file
    ? `${file.name} · ${formatMaterialSize(file.size)} · Klikk for å bytte fil`
    : "";
}
function renderCategories(subject, selected = "") {
  const select = $("materialCategory");
  const options = CATEGORIES[subject] || CATEGORIES.voice;
  select.innerHTML = options.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
  if (selected && options.includes(selected)) select.value = selected;
}
function setSubject(subject) {
  $("materialSubject").value = subject;
  document.querySelectorAll("[data-subject-choice]").forEach((button) => {
    const active = button.dataset.subjectChoice === subject;
    button.classList.toggle("is-selected", active);
    button.setAttribute("aria-pressed", String(active));
  });
  renderCategories(subject);
}
function renderStudentSearch() {
  const query = $("studentSearch").value.trim().toLocaleLowerCase("no");
  const matches = state.students.filter((student) =>
    `${studentName(student)} ${student.email || ""}`.toLocaleLowerCase("no").includes(query)
  );
  const host = $("studentSearchResults");
  if (!query) { host.innerHTML = ""; return; }
  host.innerHTML = matches.length ? matches.map((student) => `
    <button type="button" role="option" aria-selected="${student.id === state.selectedStudentId}" data-select-student="${student.id}">
      <span class="student-result-avatar">${esc(studentName(student).charAt(0).toLocaleUpperCase("no"))}</span>
      <span><strong>${esc(studentName(student))}</strong><small>${esc(student.email || "")}</small></span>
      <i>Elev</i>
    </button>`).join("") : "<p>Ingen elever funnet.</p>";
}
function renderStudentPicker(selectedIds = []) {
  const picker = $("materialStudentPicker");
  picker.innerHTML = state.students.map((student) => `
    <label class="material-check">
      <input type="checkbox" name="studentIds" value="${student.id}" ${selectedIds.includes(student.id) ? "checked" : ""}>
      <span>${esc(studentName(student))}<small> · ${esc(student.email || "")}</small></span>
    </label>`).join("") || '<p class="picker-empty">Ingen aktive elevkontoer i studioet ennå.</p>';
}
function renderSelectedStudent(student) {
  const panel = $("selectedStudentProfile");
  if (!student) {
    panel.hidden = true;
    $("studentMaterialsTitle").textContent = "Velg en elev først";
    return;
  }
  panel.hidden = false;
  $("studentMaterialsTitle").textContent = "Materiell for " + studentName(student);
  panel.innerHTML = `
    <div class="materials-profile-main">
      <span class="materials-profile-avatar">${esc(studentName(student).charAt(0).toLocaleUpperCase("no"))}</span>
      <div><p class="eyebrow">ELEVPROFIL</p><h3>${esc(studentName(student))}</h3><p>${esc(student.email || "E-post ikke registrert")}</p></div>
    </div>
    <div class="materials-profile-stats">
      <div><span>TILGANG</span><strong>Personlig</strong><small>Synkronisert med elevkonto</small></div>
      <div><span>RESSURSER</span><strong>${state.materials.filter((item) => isAssignedTo(item, student.id)).length}</strong><small>Tilgjengelige filer og lenker</small></div>
    </div>
    <button class="materials-primary-btn" id="addMaterialForStudent" type="button"><span>＋</span> Legg til materiell</button>`;
  $("addMaterialForStudent").addEventListener("click", () => openModal(student.id));
}
function isAssignedTo(material, studentId) {
  return material.uploader_role === "teacher" && (
    material.share_with_all ||
    state.assignments.some((assignment) => assignment.material_id === material.id && assignment.student_profile_id === studentId)
  );
}
function visibleTeacherMaterials() {
  const search = $("materialSearch").value.trim().toLocaleLowerCase("no");
  const subject = $("subjectFilter").value;
  const status = $("statusFilter").value;
  return state.materials.filter((item) => {
    if (item.uploader_role !== "teacher") return false;
    if (state.selectedStudentId && !isAssignedTo(item, state.selectedStudentId)) return false;
    if (!state.selectedStudentId) return false;
    if (subject !== "all" && item.subject !== subject) return false;
    if (status === "published" && !item.is_published) return false;
    if (status === "draft" && item.is_published) return false;
    return [item.title, item.description, item.category, item.subject, materialTypeLabel(item.resource_type)]
      .join(" ").toLocaleLowerCase("no").includes(search);
  });
}
function renderMaterials() {
  const grid = $("materialsGrid"), empty = $("materialsEmpty");
  const list = visibleTeacherMaterials();
  grid.innerHTML = list.map((item) => {
    const subject = item.subject === "piano" ? "PIANO" : item.subject === "voice" ? "VOKAL" : "MUSIKK";
    const downloadButton = item.storage_path
      ? `<button type="button" data-download-material="${item.id}">Åpne fil ↓</button>`
      : `<a href="${esc(item.external_url)}" target="_blank" rel="noopener noreferrer">Åpne ressurs ↗</a>`;
    return `
      <article class="material-library-card">
        <div class="material-card-art ${item.subject === "piano" ? "art-piano" : "art-voice"}">
          <span>${materialIcon(item.resource_type, item.subject)}</span><small>${subject}</small><i>${esc(item.category || materialTypeLabel(item.resource_type))}</i>
        </div>
        <div class="material-library-copy">
          <div class="material-card-meta"><span>${esc(materialTypeLabel(item.resource_type))}</span><b class="${item.is_published ? "published" : "draft"}">${item.is_published ? "PUBLISERT" : "UTKAST"}</b></div>
          <h3>${esc(item.title)}</h3><p>${esc(item.description || "Ingen beskrivelse lagt til.")}</p>
          <div class="material-assignment">${item.share_with_all ? "Alle aktive elever" : state.assignments.filter((assignment) => assignment.material_id === item.id).map((assignment) => studentName(state.students.find((student) => student.id === assignment.student_profile_id))).join(", ") || "Ingen elever valgt"}</div>
          <div class="material-card-actions">${downloadButton}
            <button type="button" data-toggle-material="${item.id}">${item.is_published ? "Avpubliser" : "Publiser"}</button>
            <button type="button" class="delete-material" data-delete-material="${item.id}" aria-label="Slett ${esc(item.title)}">Slett</button>
          </div>
          <small class="material-file-meta">${item.file_name ? esc(item.file_name) + " · " + formatMaterialSize(item.file_size_bytes) : "Ekstern ressurs"}</small>
        </div>
      </article>`;
  }).join("");
  grid.hidden = list.length === 0;
  empty.hidden = list.length > 0 || !state.selectedStudentId;
  if (!state.selectedStudentId) {
    empty.hidden = true;
  } else if (!list.length) {
    empty.querySelector("h3").textContent = "Ingen materiell ennå";
    empty.querySelector("p").textContent = "Legg til en ressurs for denne eleven, eller del den med alle elevene dine.";
  }
  $("totalMaterials").textContent = String(state.materials.length).padStart(2, "0");
  $("publishedMaterials").textContent = String(state.materials.filter((item) => item.uploader_role === "teacher" && item.is_published).length).padStart(2, "0");
  $("assignedMaterials").textContent = String(state.materials.filter((item) => item.uploader_role === "teacher" && (item.share_with_all || state.assignments.some((assignment) => assignment.material_id === item.id))).length).padStart(2, "0");
  grid.querySelectorAll("[data-download-material]").forEach((button) => button.addEventListener("click", () => download(button.dataset.downloadMaterial)));
  grid.querySelectorAll("[data-toggle-material]").forEach((button) => button.addEventListener("click", () => togglePublished(button.dataset.toggleMaterial)));
  grid.querySelectorAll("[data-delete-material]").forEach((button) => button.addEventListener("click", () => deleteMaterial(button.dataset.deleteMaterial)));
}
function renderStudentInbox() {
  const host = $("teacherStudentSubmissions"), empty = $("teacherStudentSubmissionsEmpty");
  const submissions = state.materials.filter((item) => item.uploader_role === "student")
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  $("studentSubmissionCount").textContent = String(submissions.length).padStart(2, "0") + " INNSENDINGER";
  host.innerHTML = submissions.map((item) => {
    const student = state.students.find((entry) => entry.id === item.student_profile_id);
    const date = new Date(item.created_at).toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric" });
    return `
      <article class="student-inbox-item">
        <div class="student-inbox-file-icon">${materialIcon(item.resource_type, item.subject)}</div>
        <div class="student-inbox-copy">
          <small>${esc(studentName(student))} · ${date} · ${item.subject === "piano" ? "Piano" : "Vokal"}</small>
          <strong>${esc(item.title)}</strong><span>${esc(item.description || "Ingen kommentar")}</span>
          <em>${esc(item.file_name || "Fil")} · ${formatMaterialSize(item.file_size_bytes)}</em>
        </div>
        <div class="student-inbox-actions">
          <b class="${item.reviewed_at ? "is-reviewed" : ""}">${item.reviewed_at ? "SETT PÅ" : "NY"}</b>
          <button type="button" data-incoming-download="${item.id}">Last ned ↓</button>
          <button type="button" data-mark-reviewed="${item.id}">${item.reviewed_at ? "Sett som ny" : "Marker sett på"}</button>
        </div>
      </article>`;
  }).join("");
  empty.hidden = submissions.length > 0;
  host.hidden = submissions.length === 0;
  $("studentSubmissionsInbox").hidden = submissions.length === 0;
  host.querySelectorAll("[data-incoming-download]").forEach((button) => button.addEventListener("click", () => download(button.dataset.incomingDownload)));
  host.querySelectorAll("[data-mark-reviewed]").forEach((button) => button.addEventListener("click", () => markReviewed(button.dataset.markReviewed)));
}
async function download(id) {
  const item = state.materials.find((entry) => entry.id === id);
  if (!item?.storage_path) return;
  try { await downloadMaterialFile(item.storage_path, item.file_name); }
  catch (error) { setFeedback(explainMaterialError(error), true); }
}
async function togglePublished(id) {
  const item = state.materials.find((entry) => entry.id === id);
  if (!item) return;
  if (!item.is_published && !item.storage_path && !item.external_url) {
    setFeedback("Legg til en fil eller lenke før du publiserer.", true);
    return;
  }
  const { error } = await supabase.from("classroom_materials")
    .update({ is_published: !item.is_published, updated_at: new Date().toISOString() })
    .eq("id", id).eq("studio_id", state.studioId);
  if (error) { setFeedback(explainMaterialError(error), true); return; }
  await loadMaterials();
}
async function markReviewed(id) {
  const item = state.materials.find((entry) => entry.id === id);
  if (!item) return;
  const reviewedAt = item.reviewed_at ? null : new Date().toISOString();
  const { error } = await supabase.from("classroom_materials")
    .update({ reviewed_at: reviewedAt, reviewed_by: reviewedAt ? state.user.id : null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("studio_id", state.studioId);
  if (error) { setFeedback(explainMaterialError(error), true); return; }
  await loadMaterials();
}
async function deleteMaterial(id) {
  const item = state.materials.find((entry) => entry.id === id);
  if (!item || !window.confirm("Slette denne ressursen permanent?")) return;
  try {
    if (item.storage_path) await removeMaterialFile(item.storage_path);
    const { error } = await supabase.from("classroom_materials").delete()
      .eq("id", id).eq("studio_id", state.studioId);
    if (error) throw error;
    await loadMaterials();
  } catch (error) {
    setFeedback(explainMaterialError(error), true);
  }
}
async function loadMaterials() {
  if (state.loading) {
    state.refreshPending = true;
    return;
  }
  state.loading = true;
  try {
    do {
      state.refreshPending = false;
      const [materialsResult, assignmentResult] = await Promise.all([
        supabase.from("classroom_materials")
          .select("id, studio_id, student_profile_id, uploaded_by, uploader_role, title, description, subject, category, resource_type, file_name, mime_type, file_size_bytes, storage_path, external_url, is_published, share_with_all, reviewed_at, created_at, updated_at")
          .eq("studio_id", state.studioId).order("created_at", { ascending: false }).limit(500),
        supabase.from("classroom_material_assignments")
          .select("studio_id, material_id, student_profile_id")
          .eq("studio_id", state.studioId).limit(2000)
      ]);
      if (materialsResult.error) throw materialsResult.error;
      if (assignmentResult.error) throw assignmentResult.error;
      state.materials = materialsResult.data || [];
      state.assignments = assignmentResult.data || [];
      const selected = state.students.find((student) => student.id === state.selectedStudentId);
      renderSelectedStudent(selected || null);
      renderMaterials();
      renderStudentInbox();
    } while (state.refreshPending);
  } catch (error) {
    setFeedback(explainMaterialError(error), true);
  } finally {
    state.loading = false;
  }
}
function openModal(studentId = state.selectedStudentId) {
  const form = $("materialForm");
  form.reset();
  state.selectedFile = null;
  fileDisplay(null);
  setFeedback("");
  renderStudentPicker(studentId ? [studentId] : []);
  setSubject(state.students.find((student) => student.id === studentId)?.subject === "piano" ? "piano" : "voice");
  $("allStudents").checked = false;
  $("materialStudentPicker").hidden = false;
  $("materialModalTitle").textContent = "Legg til materiell";
  $("materialModal").hidden = false;
  document.body.classList.add("modal-open");
  form.elements.title.focus();
}
function closeModal() {
  $("materialModal").hidden = true;
  document.body.classList.remove("modal-open");
  $("materialForm").reset();
  state.selectedFile = null;
  fileDisplay(null);
  setFeedback("");
}
async function submitMaterial(event) {
  event.preventDefault();
  const form = $("materialForm");
  const data = new FormData(form);
  const url = String(data.get("url") || "").trim();
  const selectedIds = data.getAll("studentIds").map(String);
  const allStudents = $("allStudents").checked;
  const file = state.selectedFile;
  let details = null;

  if (!allStudents && !selectedIds.length) { setFeedback("Velg minst én elev, eller del med alle elevene.", true); return; }
  if (url) {
    try { const parsed = new URL(url); if (!["http:", "https:"].includes(parsed.protocol)) throw new Error(); }
    catch { setFeedback("Bruk en gyldig lenke som starter med https://", true); return; }
  }
  if (!file && !url) { setFeedback("Last opp en fil eller legg til en ekstern lenke før du lagrer.", true); return; }
  try { if (file) details = inspectMaterialFile(file); }
  catch (error) { setFeedback(error.message, true); return; }

  const materialId = createMaterialId();
  const storagePath = file ? makeMaterialStoragePath(state.studioId, materialId, details) : null;
  const selectedType = String(data.get("type") || "pdf");
  let resourceType = file ? (["audio", "video", "midi", "sheet_music", "archive"].includes(details.resourceType) ? details.resourceType : (TYPE_MAP[selectedType] || details.resourceType)) : "link";
  if (file && selectedType === "exercise" && details.resourceType === "document") resourceType = "exercise";
  const item = {
    id: materialId, studio_id: state.studioId, student_profile_id: null,
    uploaded_by: state.user.id, uploader_role: "teacher",
    title: String(data.get("title") || "").trim(),
    description: String(data.get("description") || "").trim(),
    subject: String(data.get("subject") || "voice"),
    category: String(data.get("category") || "").trim(),
    resource_type: resourceType,
    file_name: file?.name || null,
    mime_type: details?.mimeType || null,
    file_size_bytes: file?.size || null,
    storage_path: storagePath,
    external_url: url || null,
    is_published: false,
    share_with_all: allStudents
  };

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  setFeedback("Lagrer ressursen …");
  try {
    const { error: insertError } = await supabase.from("classroom_materials").insert(item);
    if (insertError) throw insertError;
    if (file) {
      setFeedback("Laster opp filen … 0 %");
      try {
        await uploadMaterialFile(file, storagePath, (percent) => setFeedback("Laster opp filen … " + percent + " %"));
      } catch (uploadError) {
        await supabase.from("classroom_materials").delete().eq("id", materialId);
        throw uploadError;
      }
    }
    if (!allStudents) {
      const rows = selectedIds.map((studentId) => ({
        studio_id: state.studioId, material_id: materialId, student_profile_id: studentId
      }));
      const { error: assignmentError } = await supabase.from("classroom_material_assignments").insert(rows);
      if (assignmentError) {
        if (storagePath) await removeMaterialFile(storagePath).catch(() => {});
        await supabase.from("classroom_materials").delete().eq("id", materialId);
        throw assignmentError;
      }
    }
    const shouldPublish = data.get("published") === "on";
    if (shouldPublish) {
      const { error: publishError } = await supabase.from("classroom_materials")
        .update({ is_published: true, updated_at: new Date().toISOString() })
        .eq("id", materialId).eq("studio_id", state.studioId);
      if (publishError) {
        if (storagePath) await removeMaterialFile(storagePath).catch(() => {});
        await supabase.from("classroom_material_assignments").delete().eq("material_id", materialId);
        await supabase.from("classroom_materials").delete().eq("id", materialId);
        throw publishError;
      }
    }
    await loadMaterials();
    closeModal();
  } catch (error) {
    setFeedback(explainMaterialError(error), true);
  } finally {
    button.disabled = false;
  }
}
async function initialize() {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session?.user) { location.replace("./account.html"); return; }
    state.user = session.user;

    const { data: memberships, error: membershipError } = await supabase.from("studio_members")
      .select("studio_id, role, status").eq("user_id", state.user.id)
      .eq("status", "active").in("role", ["owner", "teacher"]);
    if (membershipError) throw membershipError;
    const staff = memberships?.[0];
    if (!staff) { location.replace("./account.html"); return; }
    state.studioId = staff.studio_id;

    const { data: members, error: membersError } = await supabase.from("studio_members")
      .select("id").eq("studio_id", state.studioId).eq("role", "student").eq("status", "active");
    if (membersError) throw membersError;
    const memberIds = (members || []).map((member) => member.id);
    if (memberIds.length) {
      const { data: students, error: studentsError } = await supabase.from("student_profiles")
        .select("id, studio_member_id, preferred_name, email")
        .eq("studio_id", state.studioId).in("studio_member_id", memberIds)
        .order("preferred_name", { ascending: true });
      if (studentsError) throw studentsError;
      state.students = students || [];
    }

    const badge = document.querySelector(".preview-pill");
    if (badge) badge.innerHTML = "<i></i> LIVE-STUDIO";
    const note = document.querySelector(".materials-demo-note");
    if (note) {
      const copy = note.querySelector("p");
      if (copy) copy.innerHTML = "<strong>Synkronisert læringsbibliotek.</strong> Alle filer lagres sikkert i studioet og deles direkte med valgte elever. Endringer oppdateres i begge kontoene.";
      const status = note.querySelector("b");
      if (status) status.textContent = "LIVE";
    }
    const footer = document.querySelector(".main-footer span:last-child");
    if (footer) footer.textContent = "TEACHER STUDIO · LIVE";
    const sidebarStatus = document.querySelector(".sidebar-footer span:last-child");
    if (sidebarStatus) sidebarStatus.innerHTML = "TEACHER <b>·</b> LIVE";
    const navCount = $("teacherActiveNavCount");
    if (navCount) navCount.textContent = String(state.students.length).padStart(2, "0");

    renderStudentSearch();
    renderStudentPicker();
    await loadMaterials();
    const channel = supabase.channel("teacher-materials:" + state.studioId)
      .on("postgres_changes", { event: "*", schema: "public", table: "classroom_materials", filter: "studio_id=eq." + state.studioId }, loadMaterials)
      .on("postgres_changes", { event: "*", schema: "public", table: "classroom_material_assignments", filter: "studio_id=eq." + state.studioId }, loadMaterials)
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn("Teacher materials realtime sync interrupted");
      });
    state.channel = channel;
    window.addEventListener("focus", loadMaterials);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadMaterials(); });
  } catch (error) {
    console.error("Teacher materials initialization failed", { message: error?.message || "Unknown error", code: error?.code || null });
    setFeedback(explainMaterialError(error), true);
    $("materialsGrid").hidden = true;
    $("materialsEmpty").hidden = false;
    $("materialsEmpty").querySelector("p").textContent = "Kunne ikke laste biblioteket. Oppdater siden og prøv igjen.";
  }
}

$("openMaterialModal").addEventListener("click", () => openModal());
$("emptyAddMaterial").addEventListener("click", () => openModal());
$("closeMaterialModal").addEventListener("click", closeModal);
$("cancelMaterialModal").addEventListener("click", closeModal);
$("materialForm").addEventListener("submit", submitMaterial);
$("allStudents").addEventListener("change", () => { $("materialStudentPicker").hidden = $("allStudents").checked; });
$("studentSearch").addEventListener("input", () => {
  if (state.selectedStudentId) {
    state.selectedStudentId = "";
    $("materialSearch").disabled = true;
    $("subjectFilter").disabled = true;
    $("statusFilter").disabled = true;
    renderSelectedStudent(null);
    renderMaterials();
  }
  renderStudentSearch();
});
$("studentSearchResults").addEventListener("click", (event) => {
  const button = event.target.closest("[data-select-student]");
  if (!button) return;
  state.selectedStudentId = button.dataset.selectStudent;
  $("studentSearch").value = studentName(state.students.find((student) => student.id === state.selectedStudentId));
  $("studentSearchResults").innerHTML = "";
  $("materialSearch").disabled = false;
  $("subjectFilter").disabled = false;
  $("statusFilter").disabled = false;
  renderSelectedStudent(state.students.find((student) => student.id === state.selectedStudentId));
  renderMaterials();
});
["materialSearch", "subjectFilter", "statusFilter"].forEach((id) =>
  $(id).addEventListener(id === "materialSearch" ? "input" : "change", renderMaterials)
);
document.querySelectorAll("[data-subject-choice]").forEach((button) =>
  button.addEventListener("click", () => setSubject(button.dataset.subjectChoice))
);

const dropzone = $("materialDropzone"), fileInput = $("materialFileInput"), modal = $("materialModal");
function acceptFile(file) {
  if (!file) return;
  try { inspectMaterialFile(file); }
  catch (error) { setFeedback(error.message, true); return; }
  const transfer = new DataTransfer();
  transfer.items.add(file);
  fileInput.files = transfer.files;
  fileDisplay(file);
  setFeedback("");
}
dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInput.click(); }
});
fileInput.accept = ACCEPT;
fileInput.addEventListener("change", () => acceptFile(fileInput.files?.[0]));
["dragenter", "dragover"].forEach((type) => dropzone.addEventListener(type, (event) => {
  event.preventDefault();
  dropzone.classList.add("is-dragging");
}));
["dragleave", "drop"].forEach((type) => dropzone.addEventListener(type, (event) => {
  event.preventDefault();
  dropzone.classList.remove("is-dragging");
}));
dropzone.addEventListener("drop", (event) => acceptFile(event.dataTransfer?.files?.[0]));
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !modal.hidden) closeModal(); });
$("teacherMobileMenu")?.addEventListener("click", () => {
  const open = $("teacherSidebar").classList.toggle("is-open");
  $("teacherMobileMenu").setAttribute("aria-expanded", String(open));
});
document.querySelectorAll("[data-teacher-nav]").forEach((link) => link.addEventListener("click", () => {
  $("teacherSidebar").classList.remove("is-open");
  $("teacherMobileMenu")?.setAttribute("aria-expanded", "false");
}));

renderCategories("voice");
initialize();
