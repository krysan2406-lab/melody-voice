import { supabase } from "./core/supabase-client.js?v=20261209-2";
import {
  createMaterialId, makeMaterialStoragePath, inspectMaterialFile,
  uploadMaterialFile, downloadMaterialFile, removeMaterialFile,
  formatMaterialSize, materialTypeLabel, materialIcon, isYouTubeUrl, explainMaterialError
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
  link: "link", exercise: "exercise", midi: "midi", image: "image", archive: "archive"
};
const RESOURCE_TYPES = [
  { value: "pdf", label: "PDF / dokument", resource: "document" },
  { value: "audio", label: "Lyd / opptak", resource: "audio" },
  { value: "video", label: "Video", resource: "video" },
  { value: "sheet", label: "Noter", resource: "sheet_music" },
  { value: "link", label: "YouTube / lenke", resource: "link" },
  { value: "exercise", label: "Øvelse / oppgave", resource: "exercise" },
  { value: "midi", label: "MIDI", resource: "midi" },
  { value: "image", label: "Bilde", resource: "image" },
  { value: "archive", label: "ZIP / arkiv", resource: "archive" }
];
const ACCEPT = ".pdf,.doc,.docx,.odt,.rtf,.txt,.md,.ppt,.pptx,.xls,.xlsx,.csv,.mp3,.wav,.m4a,.aac,.ogg,.oga,.flac,.aiff,.aif,.opus,.mp4,.mov,.m4v,.webm,.png,.jpg,.jpeg,.webp,.heic,.svg,.musicxml,.xml,.mxl,.mscz,.mscx,.sib,.mus,.musx,.ly,.abc,.gp,.gp3,.gp4,.gp5,.gp6,.gp7,.gp8,.mid,.midi,.zip,.rar,.7z";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function setResourceType(value) {
  const select = $("materialType");
  if (!select || !RESOURCE_TYPES.some((item) => item.value === value)) return;
  select.value = value;
  document.querySelectorAll("[data-resource-choice]").forEach((button) => {
    const active = button.dataset.resourceChoice === value;
    button.classList.toggle("is-selected", active);
    button.setAttribute("aria-pressed", String(active));
  });

  const isLink = value === "link";
  $("materialFileField").hidden = isLink;
  $("materialUrlField").hidden = !isLink;
  $("materialUrlInput").required = isLink;
  if (isLink) {
    $("materialFileInput").value = "";
    state.selectedFile = null;
    fileDisplay(null);
  } else {
    $("materialUrlInput").value = "";
  }
}
function renderResourceTypeChoices() {
  $("materialTypeChoices").innerHTML = RESOURCE_TYPES.map((item) => `
    <button type="button" class="material-type-choice" data-resource-choice="${item.value}" aria-pressed="${item.value === "pdf"}">
      <span class="material-type-choice-icon">${materialIcon(item.resource, "")}</span>
      <span>${esc(item.label)}</span>
    </button>`).join("");
  $("materialTypeChoices").addEventListener("click", (event) => {
    const button = event.target.closest("[data-resource-choice]");
    if (button) setResourceType(button.dataset.resourceChoice);
  });
  setResourceType("pdf");
}
function studentName(student) {
  return student?.preferred_name?.trim() || "Elev";
}
function studentSubjects(student) {
  const stored = Array.isArray(student?.subjects) ? student.subjects : [];
  return ["voice", "piano"].filter((subject) => stored.includes(subject));
}
function studentSubjectsLabel(student) {
  const subjects = studentSubjects(student);
  if (subjects.length === 2) return "Vokal og piano";
  if (subjects[0] === "voice") return "Vokal";
  if (subjects[0] === "piano") return "Piano";
  return "Fag ikke registrert";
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
    `${studentName(student)} ${studentSubjectsLabel(student)}`.toLocaleLowerCase("no").includes(query)
  );
  const host = $("studentSearchResults");
  host.innerHTML = matches.length ? matches.map((student) => {
    const selected = student.id === state.selectedStudentId;
    return `
      <button type="button" role="option" aria-selected="${selected}" data-select-student="${student.id}">
        <span class="student-result-avatar">${esc(studentName(student).charAt(0).toLocaleUpperCase("no"))}</span>
        <span><strong>${esc(studentName(student))}</strong><small>${esc(studentSubjectsLabel(student))}</small></span>
        <i>${selected ? "Valgt" : "Åpne elev"}</i>
      </button>`;
  }).join("") : '<p class="picker-empty">Ingen elever funnet.</p>';
}
function renderStudentPicker(studentId = state.selectedStudentId) {
  const picker = $("materialStudentPicker");
  const student = state.students.find((entry) => entry.id === studentId);
  picker.innerHTML = student
    ? `<div class="material-selected-recipient"><strong>${esc(studentName(student))}</strong><small>Dette materialet blir bare knyttet til denne eleven og vises i elevens bibliotek.</small></div>`
    : '<p class="picker-empty">Velg en elev i listen før du legger til materiell.</p>';
}
function renderSelectedStudent(student) {
  const panel = $("selectedStudentProfile");
  const workspace = $("studentMaterialsWorkspace");
  if (workspace) workspace.hidden = !student;
  if (!student) {
    panel.hidden = true;
    $("studentMaterialsTitle").textContent = "Velg en elev først";
    return;
  }
  panel.hidden = false;
  $("studentMaterialsTitle").textContent = "Materiell for " + studentName(student);
  const assignedCount = state.materials.filter((item) => isVisibleInStudentDossier(item, student.id)).length;
  panel.innerHTML = `
    <div class="materials-profile-main">
      <span class="materials-profile-avatar">${esc(studentName(student).charAt(0).toLocaleUpperCase("no"))}</span>
      <div><p class="eyebrow">ELEVENS MATERIALLIBRARY</p><h3>${esc(studentName(student))}</h3><p>${esc(studentSubjectsLabel(student))}</p></div>
    </div>
    <div class="materials-profile-stats">
      <div><span>RESSURSER</span><strong>${assignedCount}</strong><small>Fra både elev og lærer</small></div>
      <div><span>NYE INNSENDINGER</span><strong>${state.materials.filter((item) => item.uploader_role === "student" && item.student_profile_id === student.id && !item.reviewed_at).length}</strong><small>Venter på gjennomgang</small></div>
      <div><span>UNDERVISNINGSFAG</span><strong>${esc(studentSubjectsLabel(student))}</strong><small>Registrert på elevprofilen</small></div>
    </div>
    <button class="materials-primary-btn" id="addMaterialForStudent" type="button"><span>＋</span> Legg til materiell</button>`;
  $("addMaterialForStudent").addEventListener("click", () => openModal(student.id));
}
function isAssignedTo(material, studentId) {
  return material.uploader_role === "teacher" && (
    material.share_with_all ||
    state.assignments.some((assignment) =>
      assignment.material_id === material.id && assignment.student_profile_id === studentId
    )
  );
}
function isVisibleInStudentDossier(material, studentId) {
  if (material.uploader_role === "student") return material.student_profile_id === studentId;
  return isAssignedTo(material, studentId);
}
function visibleTeacherMaterials() {
  const search = $("materialSearch").value.trim().toLocaleLowerCase("no");
  const subject = $("subjectFilter").value;
  const status = $("statusFilter").value;
  const sort = $("materialSort")?.value || "newest";
  if (!state.selectedStudentId) return [];

  const filtered = state.materials.filter((item) => {
    if (!isVisibleInStudentDossier(item, state.selectedStudentId)) return false;
    if (subject !== "all" && item.subject !== subject) return false;
    if (status === "student" && item.uploader_role !== "student") return false;
    if (status === "published" && (item.uploader_role !== "teacher" || !item.is_published)) return false;
    if (status === "draft" && (item.uploader_role !== "teacher" || item.is_published)) return false;
    return [
      item.title, item.description, item.category, item.subject,
      item.file_name, item.uploader_role, materialTypeLabel(item.resource_type)
    ].join(" ").toLocaleLowerCase("no").includes(search);
  });

  const dateValue = (item) => {
    const value = Date.parse(item.created_at || "");
    return Number.isFinite(value) ? value : 0;
  };
  const sizeValue = (item) => {
    if (item.file_size_bytes === null || item.file_size_bytes === undefined || item.file_size_bytes === "") return null;
    const value = Number(item.file_size_bytes);
    return Number.isFinite(value) && value >= 0 ? value : null;
  };

  return filtered.sort((a, b) => {
    if (sort === "oldest") return dateValue(a) - dateValue(b) || String(a.id).localeCompare(String(b.id));
    if (sort === "size-desc" || sort === "size-asc") {
      const aSize = sizeValue(a), bSize = sizeValue(b);
      // External links have no file size and stay at the bottom for both size orders.
      if (aSize === null && bSize !== null) return 1;
      if (bSize === null && aSize !== null) return -1;
      if (aSize !== null && bSize !== null && aSize !== bSize) {
        return sort === "size-desc" ? bSize - aSize : aSize - bSize;
      }
      return dateValue(b) - dateValue(a);
    }
    if (sort === "title-asc" || sort === "title-desc") {
      const result = String(a.title || a.file_name || "").localeCompare(
        String(b.title || b.file_name || ""), "no", { sensitivity: "base" }
      );
      return sort === "title-desc" ? -result : result;
    }
    return dateValue(b) - dateValue(a) || String(a.id).localeCompare(String(b.id));
  });
}
function renderStatOdometer(element, value) {
  if (!element) return;
  const nextValue = Math.max(0, Number(value) || 0);
  const previousValue = Number(element.dataset.statValue ?? 0);
  const nextText = String(nextValue);
  const previousText = String(previousValue).padStart(nextText.length, "0");
  const startText = previousText.length > nextText.length
    ? previousText.slice(-nextText.length)
    : previousText.padStart(nextText.length, "0");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  element.dataset.statValue = String(nextValue);
  element.setAttribute("aria-label", String(nextValue));

  if (reducedMotion || nextValue === previousValue) {
    element.textContent = String(nextValue);
    return;
  }

  const digits = [...nextText].map((digit, index) => {
    const startDigit = Number(startText[index] || 0);
    const endDigit = Number(digit);
    const steps = nextValue > previousValue
      ? (endDigit - startDigit + 10) % 10
      : (startDigit - endDigit + 10) % 10;
    const sequence = Array.from({ length: steps + 1 }, (_, step) =>
      (startDigit + (nextValue > previousValue ? step : -step) + 10) % 10
    );
    return { sequence, steps, index };
  });

  element.innerHTML = digits.map(({ sequence, steps, index }) => `
    <span class="materials-stat-digit" aria-hidden="true">
      <span class="materials-stat-reel" data-steps="${steps}" style="--digit-delay:${index * 55}ms">
        ${sequence.map((number) => `<span>${number}</span>`).join("")}
      </span>
    </span>`).join("");

  requestAnimationFrame(() => {
    element.querySelectorAll(".materials-stat-reel").forEach((reel) => {
      const steps = Number(reel.dataset.steps || 0);
      reel.style.transform = `translateY(${nextValue >= previousValue ? -steps : -steps}em)`;
      reel.classList.add("is-rolling");
    });
  });
}

function renderMaterialStats() {
  const activeStudentIds = new Set(state.students.map((student) => student.id));
  const assignedMaterialIds = new Set(
    state.assignments
      .filter((assignment) => activeStudentIds.has(assignment.student_profile_id))
      .map((assignment) => assignment.material_id)
  );
  const sharedWithStudents = state.materials.filter((item) =>
    item.uploader_role === "teacher" &&
    item.is_published &&
    activeStudentIds.size > 0 &&
    (item.share_with_all || assignedMaterialIds.has(item.id))
  ).length;
  const pendingSubmissions = state.materials.filter((item) =>
    item.uploader_role === "student" && !item.reviewed_at
  ).length;

  // Roll each live count from its previous value to the latest total.
  renderStatOdometer($("totalMaterials"), state.materials.length);
  renderStatOdometer($("assignedMaterials"), sharedWithStudents);
  renderStatOdometer($("pendingSubmissions"), pendingSubmissions);
  document.querySelector(".materials-stats")?.classList.add("is-ready");
}

function renderMaterials() {
  const grid = $("materialsGrid"), empty = $("materialsEmpty");
  const list = visibleTeacherMaterials();
  grid.innerHTML = list.map((item) => {
    const fromStudent = item.uploader_role === "student";
    const subject = item.subject === "piano" ? "PIANO" : item.subject === "voice" ? "VOKAL" : "MUSIKK";
    const downloadButton = item.storage_path
      ? `<button type="button" data-download-material="${item.id}">Last ned fil ↓</button>`
      : item.external_url
        ? `<a href="${esc(item.external_url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${isYouTubeUrl(item.external_url) ? "Se YouTube-video ↗" : "Åpne lenke ↗"}</a>`
        : '<span class="no-file">Ingen fil</span>';
    const statusLabel = fromStudent
      ? (item.reviewed_at ? "GJENNOMGÅTT" : "NY INNSENDING")
      : (item.is_published ? "PUBLISERT" : "UTKAST");
    const originLabel = fromStudent ? "LASTET OPP AV ELEVEN" : "LASTET OPP AV LÆRER";
    const actions = fromStudent
      ? `<button type="button" data-mark-reviewed="${item.id}">${item.reviewed_at ? "Marker som ny" : "Marker gjennomgått"}</button>
         <button type="button" class="delete-material" data-delete-material="${item.id}" aria-label="Slett ${esc(item.title)}">Slett</button>`
      : `<button type="button" data-toggle-material="${item.id}">${item.is_published ? "Avpubliser" : "Publiser"}</button>
         <button type="button" class="delete-material" data-delete-material="${item.id}" aria-label="Slett ${esc(item.title)}">Slett</button>`;
    return `
      <article class="material-library-card ${fromStudent ? "is-student-submission" : "is-teacher-resource"}">
        <div class="material-card-art ${item.subject === "piano" ? "art-piano" : "art-voice"}">
          <span>${materialIcon(item.resource_type, item.subject, item.external_url)}</span><small>${subject}</small><i>${esc(item.category || materialTypeLabel(item.resource_type))}</i>
        </div>
        <div class="material-library-copy">
          <div class="material-card-meta"><span>${esc(materialTypeLabel(item.resource_type))}</span><b class="${fromStudent ? (item.reviewed_at ? "published" : "draft") : (item.is_published ? "published" : "draft")}">${statusLabel}</b></div>
          <h3>${esc(item.title)}</h3><p>${esc(item.description || item.file_name || "Ingen beskrivelse lagt til.")}</p>
          <div class="material-assignment"><strong>${originLabel}</strong> · ${fromStudent ? "Elevens egen innsending" : "Delt kun med " + esc(studentName(state.students.find((student) => student.id === state.selectedStudentId)))}</div>
          <div class="material-card-actions">${downloadButton}${actions}</div>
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
    empty.querySelector("p").textContent = "Materialer som du deler med denne eleven, og filer eleven selv sender inn, vises samlet her.";
  }
  renderMaterialStats();
  grid.querySelectorAll("[data-download-material]").forEach((button) => button.addEventListener("click", () => download(button.dataset.downloadMaterial)));
  grid.querySelectorAll("[data-toggle-material]").forEach((button) => button.addEventListener("click", () => togglePublished(button.dataset.toggleMaterial)));
  grid.querySelectorAll("[data-mark-reviewed]").forEach((button) => button.addEventListener("click", () => markReviewed(button.dataset.markReviewed)));
  grid.querySelectorAll("[data-delete-material]").forEach((button) => button.addEventListener("click", () => deleteMaterial(button.dataset.deleteMaterial)));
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
async function fetchAllRows(buildQuery, pageSize) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await buildQuery().range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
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
      const [materials, assignments] = await Promise.all([
        fetchAllRows(() => supabase.from("classroom_materials")
          .select("id, studio_id, student_profile_id, uploaded_by, uploader_role, title, description, subject, category, resource_type, file_name, mime_type, file_size_bytes, storage_path, external_url, is_published, share_with_all, reviewed_at, created_at, updated_at")
          .eq("studio_id", state.studioId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true }), 500),
        fetchAllRows(() => supabase.from("classroom_material_assignments")
          .select("studio_id, material_id, student_profile_id")
          .eq("studio_id", state.studioId)
          .order("material_id", { ascending: true })
          .order("student_profile_id", { ascending: true }), 1000)
      ]);
      state.materials = materials;
      state.assignments = assignments;
      const selected = state.students.find((student) => student.id === state.selectedStudentId);
      renderSelectedStudent(selected || null);
      renderMaterials();
    } while (state.refreshPending);
  } catch (error) {
    setFeedback(explainMaterialError(error), true);
  } finally {
    state.loading = false;
  }
}
function openModal(studentId = state.selectedStudentId) {
  const student = state.students.find((entry) => entry.id === studentId);
  if (!student) {
    setFeedback("Velg en elev i listen før du legger til materiell.", true);
    $("studentSearch").focus();
    return;
  }
  state.selectedStudentId = student.id;
  renderStudentSearch();
  renderSelectedStudent(student);
  const form = $("materialForm");
  form.reset();
  state.selectedFile = null;
  fileDisplay(null);
  setResourceType("pdf");
  setFeedback("");
  renderStudentPicker(student.id);
  const registeredSubjects = studentSubjects(student);
  setSubject(registeredSubjects.includes("voice") ? "voice" : registeredSubjects.includes("piano") ? "piano" : "voice");
  $("materialModalTitle").textContent = "Legg til materiell for " + studentName(student);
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
  setResourceType("pdf");
  setFeedback("");
}
async function submitMaterial(event) {
  event.preventDefault();
  const form = $("materialForm");
  const data = new FormData(form);
  const url = String(data.get("url") || "").trim();
  const selectedType = String(data.get("type") || "pdf");
  const studentId = state.selectedStudentId;
  const student = state.students.find((entry) => entry.id === studentId);
  const file = state.selectedFile;
  let details = null;
  let externalUrl = null;

  if (!student) { setFeedback("Velg én elev før du lagrer materiell.", true); return; }
  if (selectedType === "link") {
    if (!url) { setFeedback("Lim inn YouTube-lenken eller en ekstern HTTPS-adresse.", true); return; }
    if (file) { setFeedback("Fjern filen før du lagrer en ekstern lenke.", true); return; }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error();
      externalUrl = parsed.href;
    } catch {
      setFeedback("Bruk en gyldig HTTPS-lenke. YouTube-lenker som youtube.com og youtu.be støttes.", true);
      return;
    }
  } else {
    if (!file) { setFeedback("Last opp en fil eller velg YouTube / lenke som type ressurs.", true); return; }
    try { details = inspectMaterialFile(file); }
    catch (error) { setFeedback(error.message, true); return; }
  }

  const materialId = createMaterialId();
  const storagePath = file ? makeMaterialStoragePath(state.studioId, materialId, details) : null;
  let resourceType = selectedType === "link"
    ? "link"
    : (details.resourceType || TYPE_MAP[selectedType] || "document");
  if (file && selectedType === "exercise" && details.resourceType === "document") resourceType = "exercise";
  if (file && selectedType === "sheet" && details.resourceType === "document") resourceType = "sheet_music";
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
    external_url: externalUrl,
    is_published: false,
    share_with_all: false
  };

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  setFeedback("Lagrer materiell for " + studentName(student) + " …");
  let rowCreated = false;
  try {
    const { error: insertError } = await supabase.from("classroom_materials").insert(item);
    if (insertError) throw insertError;
    rowCreated = true;

    if (file) {
      setFeedback("Laster opp filen … 0 %");
      await uploadMaterialFile(file, storagePath, (percent) => setFeedback("Laster opp filen … " + percent + " %"));
    }

    const { error: assignmentError } = await supabase.from("classroom_material_assignments").insert([{
      studio_id: state.studioId, material_id: materialId, student_profile_id: studentId
    }]);
    if (assignmentError) throw assignmentError;

    const shouldPublish = data.get("published") === "on";
    if (shouldPublish) {
      const { error: publishError } = await supabase.from("classroom_materials")
        .update({ is_published: true, updated_at: new Date().toISOString() })
        .eq("id", materialId).eq("studio_id", state.studioId);
      if (publishError) throw publishError;
    }
    await loadMaterials();
    closeModal();
  } catch (error) {
    if (rowCreated) {
      await supabase.from("classroom_material_assignments").delete().eq("material_id", materialId);
      if (storagePath) await removeMaterialFile(storagePath).catch(() => {});
      await supabase.from("classroom_materials").delete().eq("id", materialId);
    }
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
        .select("id, studio_member_id, preferred_name, subjects")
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
      if (copy) copy.innerHTML = "<strong>Personlig materiell per elev.</strong> Hvert dokument knyttes til én valgt elev. Her vises både filer læreren har delt, og filer eleven har sendt inn fra sin konto.";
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
    renderStudentSearch();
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

$("emptyAddMaterial")?.addEventListener("click", () => openModal());
$("closeMaterialModal").addEventListener("click", closeModal);
$("cancelMaterialModal").addEventListener("click", closeModal);
$("materialForm").addEventListener("submit", submitMaterial);
renderResourceTypeChoices();
$("studentSearch").addEventListener("input", renderStudentSearch);
$("studentSearchResults").addEventListener("click", (event) => {
  const button = event.target.closest("[data-select-student]");
  if (!button) return;

  const clickedStudentId = button.dataset.selectStudent;
  const isAlreadyOpen = state.selectedStudentId === clickedStudentId;

  // Clicking the active student again collapses their personal library.
  state.selectedStudentId = isAlreadyOpen ? "" : clickedStudentId;
  $("studentSearch").value = "";

  const hasSelectedStudent = Boolean(state.selectedStudentId);
  $("materialSearch").disabled = !hasSelectedStudent;
  $("subjectFilter").disabled = !hasSelectedStudent;
  $("statusFilter").disabled = !hasSelectedStudent;
  $("materialSort").disabled = !hasSelectedStudent;

  renderStudentSearch();
  const selected = state.students.find((student) => student.id === state.selectedStudentId);
  renderSelectedStudent(selected);
  renderMaterials();
});
["materialSearch", "subjectFilter", "statusFilter", "materialSort"].forEach((id) =>
  $(id).addEventListener(id === "materialSearch" ? "input" : "change", renderMaterials)
);
document.querySelectorAll("[data-subject-choice]").forEach((button) =>
  button.addEventListener("click", () => setSubject(button.dataset.subjectChoice))
);

const dropzone = $("materialDropzone"), fileInput = $("materialFileInput"), modal = $("materialModal");
function acceptFile(file) {
  if (!file) return;
  if ($("materialType").value === "link") {
    setFeedback("For en YouTube-lenke trenger du ikke å laste opp en fil.", true);
    return;
  }
  let details;
  try { details = inspectMaterialFile(file); }
  catch (error) { setFeedback(error.message, true); return; }
  const transfer = new DataTransfer();
  transfer.items.add(file);
  fileInput.files = transfer.files;
  fileDisplay(file);

  if (details.resourceType === "document") {
    if (!["exercise", "sheet"].includes($("materialType").value)) setResourceType("pdf");
  } else {
    const detectedOption = {
      audio: "audio", video: "video", sheet_music: "sheet",
      midi: "midi", image: "image", archive: "archive"
    }[details.resourceType];
    if (detectedOption) setResourceType(detectedOption);
  }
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
