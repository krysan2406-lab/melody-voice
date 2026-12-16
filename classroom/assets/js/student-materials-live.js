import { escapeHtml as esc, safeExternalUrl } from "./core/security.js";
import { bindRefreshLifecycle } from "./core/refresh-lifecycle.js";
import { readPages } from "./core/query-pages.js";
import { getMaterialReadIds, markMaterialRead, isTeacherMaterial } from "./student-material-reads.js?v=20261216-1";
import { supabase } from "./core/supabase-client.js";
import { getStudentContext } from "./student-auth-context.js?v=20261209-2";
import {
  createMaterialId, makeMaterialStoragePath, inspectMaterialFile,
  uploadMaterialFile, downloadMaterialFile, formatMaterialSize,
  materialTypeLabel, materialIcon, isYouTubeUrl, explainMaterialError
} from "./classroom-materials-common.js";

const $ = (id) => document.getElementById(id);
const state = { context: null, materials: [], readIds: null, channel: null, loading: false, refreshPending: false };


function dateLabel(value) {
  return new Date(value).toLocaleDateString(
    ({ uk: "uk-UA", ru: "ru-RU", no: "nb-NO" }[document.documentElement.lang] || "nb-NO"),
    { day: "numeric", month: "short", year: "numeric" }
  );
}
function feedback(message, error = false) {
  const node = $("studentUploadFeedback");
  if (!node) return;
  node.textContent = message;
  node.dataset.state = error ? "error" : "success";
}
function render() {
  const feed = $("studentMaterialFeed");
  const empty = $("studentMaterialEmpty");
  const teacherItems = state.materials.filter(isTeacherMaterial);
  const fresh = ({uk:"Новий",ru:"Новый",no:"Ny"})[document.documentElement.lang] || "Ny";
  const ownItems = state.materials.filter((item) => item.uploader_role === "student")
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  feed.innerHTML = teacherItems.map((item) => {
    const subject = item.subject === "piano" ? "Piano" : item.subject === "voice" ? "Vokal" : "Musikk";
    const type = materialTypeLabel(item.resource_type);
    const externalUrl = safeExternalUrl(item.external_url);
    const body = `
      <span class="student-shared-icon ${item.subject === "piano" ? "piano" : "voice"}">${materialIcon(item.resource_type, item.subject, item.external_url)}</span>
      <span class="student-shared-copy">
        <small>${subject} · ${esc(type)}${item.category ? " · " + esc(item.category) : ""}</small>
        <strong>${esc(item.title)}${state.readIds && !state.readIds.has(item.id) ? ` <span class="student-material-unread" data-no-i18n>${fresh}</span>` : ""}</strong>
        <span>${esc(item.description || item.file_name || "Delt av læreren din")}</span>
      </span>
      <span class="student-shared-open">${item.storage_path ? "Last ned ↓" : (isYouTubeUrl(item.external_url) ? "Se YouTube-video ↗" : "Åpne lenke ↗")}</span>`;
    if (!item.storage_path && !externalUrl) return `<div class="student-shared-material" aria-disabled="true">${body.replace(/<span class="student-shared-open">[\s\S]*?<\/span>/, '<span class="student-shared-open">Lenken er ikke tilgjengelig</span>')}</div>`;
    return item.storage_path
      ? `<button type="button" class="student-shared-material student-shared-material-button" data-student-material-download="${esc(item.id)}">${body}</button>`
      : `<a class="student-shared-material" data-student-material-link="${esc(item.id)}" href="${esc(externalUrl)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${body}</a>`;
  }).join("");
  feed.hidden = teacherItems.length === 0;
  empty.hidden = teacherItems.length > 0;
  $("studentMaterialCount").textContent = String(teacherItems.length).padStart(2, "0") + " RESSURSER";

  const submissions = $("studentSubmissionList");
  submissions.innerHTML = ownItems.length ? ownItems.map((item) => `
    <div class="student-submission-row">
      <span class="student-submission-icon">${materialIcon(item.resource_type, item.subject)}</span>
      <span><strong>${esc(item.title)}</strong><small>${dateLabel(item.created_at)} · ${esc(item.file_name || "Fil")} · ${formatMaterialSize(item.file_size_bytes)}</small></span>
      <b>${item.reviewed_at ? "SETT PÅ" : "SENDT"}</b>
      <button type="button" class="student-submission-open" data-student-own-download="${esc(item.id)}">Åpne fil</button>
    </div>`).join("") : '<p class="student-submission-empty">Du har ikke sendt inn noe materiell ennå.</p>';
  $("studentOwnSubmissions").hidden = false;
  submissions.querySelectorAll("[data-student-own-download]").forEach((button) =>
    button.addEventListener("click", () => download(button.dataset.studentOwnDownload))
  );

  feed.querySelectorAll("[data-student-material-download]").forEach((button) =>
    button.addEventListener("click", () => download(button.dataset.studentMaterialDownload))
  );

  feed.querySelectorAll("[data-student-material-link]").forEach(link => {
    link.addEventListener("click", () => recordRead(state.materials.find(item => item.id === link.dataset.studentMaterialLink)));
  });

  const notice = document.querySelector(".demo-notice");
  if (notice) {
    const label = notice.querySelector(".notice-tag");
    if (label) label.textContent = "LIVE";
    const copy = notice.querySelector("p");
    if (copy) copy.innerHTML = "<strong>Ditt personlige læringsbibliotek.</strong> Materiell fra læreren og filer du sender inn, lagres sikkert og synkroniseres mellom kontoene.";
  }
}
async function recordRead(item) {
  if (!isTeacherMaterial(item) || state.readIds?.has(item.id)) return;
  try {
    await markMaterialRead(state.context, item);
    state.readIds?.add(item.id);
    render();
  } catch (error) {
    console.warn("Could not save material read status", error?.message);
    feedback(({uk:"Не вдалося зберегти статус перегляду.",ru:"Не удалось сохранить статус просмотра.",no:"Kunne ikke lagre lesestatus."})[document.documentElement.lang] || "Kunne ikke lagre lesestatus.", true);
  }
}
async function download(id) {
  const item = state.materials.find((entry) => entry.id === id);
  if (!item?.storage_path) return;
  try { await downloadMaterialFile(item.storage_path, item.file_name); await recordRead(item); }
  catch (error) { feedback(explainMaterialError(error), true); }
}
async function loadMaterials() {
  if (!state.context) return;
  if (state.loading) {
    state.refreshPending = true;
    return;
  }
  state.loading = true;
  try {
    do {
      state.refreshPending = false;
      const data = await readPages(() => supabase.from("classroom_materials")
        .select("id, studio_id, student_profile_id, uploaded_by, uploader_role, title, description, subject, category, resource_type, file_name, mime_type, file_size_bytes, storage_path, external_url, is_published, share_with_all, reviewed_at, created_at, updated_at")
        .eq("studio_id", state.context.studioId)
        .order("created_at", { ascending: false }).order("id"));
      state.materials = data || [];
      try { state.readIds = await getMaterialReadIds(state.context); }
      catch (error) { state.readIds = null; console.warn("Could not load material read status", error?.message); }
      render();
    } while (state.refreshPending);
  } catch (error) {
    console.error("Could not load synchronized student materials", { message: error?.message || "Unknown error", code: error?.code || null });
    feedback(explainMaterialError(error), true);
  } finally {
    state.loading = false;
  }
}
async function submitUpload(event) {
  event.preventDefault();
  const form = $("studentMaterialUploadForm");
  const input = $("studentMaterialFile");
  const file = input.files?.[0];
  const button = form.querySelector('button[type="submit"]');
  if (!file) { feedback("Velg en fil før du sender den.", true); return; }
  let details;
  try { details = inspectMaterialFile(file); }
  catch (error) { feedback(error.message, true); return; }

  const materialId = createMaterialId();
  const storagePath = makeMaterialStoragePath(state.context.studioId, materialId, details);
  const item = {
    id: materialId,
    studio_id: state.context.studioId,
    student_profile_id: state.context.studentId,
    uploaded_by: state.context.userId,
    uploader_role: "student",
    title: String(form.elements.title.value || "").trim(),
    description: String(form.elements.comment.value || "").trim(),
    subject: String(form.elements.subject.value || "voice"),
    category: "",
    resource_type: details.resourceType,
    file_name: file.name,
    mime_type: details.mimeType,
    file_size_bytes: file.size,
    storage_path: storagePath,
    external_url: null,
    is_published: false,
    share_with_all: false
  };

  button.disabled = true;
  feedback("Registrerer filen …");
  try {
    const { error: insertError } = await supabase.from("classroom_materials").insert(item);
    if (insertError) throw insertError;
    try {
      await uploadMaterialFile(file, storagePath, (percent) => feedback("Laster opp filen … " + percent + " %"));
    } catch (uploadError) {
      await supabase.from("classroom_materials").delete().eq("id", materialId);
      throw uploadError;
    }
    form.reset();
    $("studentUploadFileName").textContent = "Velg en fil eller dra den hit";
    feedback("Filen er sendt til læreren din og vises i lærerens materielloversikt for din elevprofil.");
    await loadMaterials();
  } catch (error) {
    console.error("Student material upload failed", { message: error?.message || "Unknown error", code: error?.code || null });
    feedback(explainMaterialError(error), true);
  } finally {
    button.disabled = false;
  }
}
async function initialize() {
  try {
    state.context = await getStudentContext();
    if (!state.context) return;
    await loadMaterials();
    state.channel = supabase.channel("student-materials:" + state.context.studentId)
      .on("postgres_changes", { event: "*", schema: "public", table: "classroom_materials", filter: "studio_id=eq." + state.context.studioId }, loadMaterials)
      .on("postgres_changes", { event: "*", schema: "public", table: "classroom_material_assignments", filter: "studio_id=eq." + state.context.studioId }, loadMaterials)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "student_material_reads", filter: "student_profile_id=eq." + state.context.studentId }, loadMaterials)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") loadMaterials();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn("Student materials realtime sync interrupted");
      });
    bindRefreshLifecycle(supabase, state.channel, loadMaterials);
  } catch (error) {
    console.error("Student materials initialization failed", { message: error?.message || "Unknown error", code: error?.code || null });
    feedback(explainMaterialError(error), true);
  }
}

const uploadForm = $("studentMaterialUploadForm");
const uploadInput = $("studentMaterialFile");
const uploadDrop = document.querySelector(".student-upload-drop");
uploadInput.accept = ".pdf,.doc,.docx,.odt,.rtf,.txt,.md,.ppt,.pptx,.xls,.xlsx,.csv,.mp3,.wav,.m4a,.aac,.ogg,.oga,.flac,.aiff,.aif,.opus,.mp4,.mov,.m4v,.webm,.png,.jpg,.jpeg,.webp,.heic,.svg,.musicxml,.xml,.mxl,.mscz,.mscx,.sib,.mus,.musx,.ly,.abc,.gp,.gp3,.gp4,.gp5,.gp6,.gp7,.gp8,.mid,.midi,.zip,.rar,.7z";
uploadInput.addEventListener("change", () => {
  const file = uploadInput.files?.[0];
  $("studentUploadFileName").textContent = file ? file.name + " · " + formatMaterialSize(file.size) : "Velg en fil eller dra den hit";
  if (file) {
    try { inspectMaterialFile(file); feedback("Klar til opplasting."); }
    catch (error) { feedback(error.message, true); }
  }
});
uploadDrop?.addEventListener("dragover", (event) => {
  event.preventDefault();
  uploadDrop.classList.add("is-dragging");
});
uploadDrop?.addEventListener("dragleave", () => uploadDrop.classList.remove("is-dragging"));
uploadDrop?.addEventListener("drop", (event) => {
  event.preventDefault();
  uploadDrop.classList.remove("is-dragging");
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  try { inspectMaterialFile(file); }
  catch (error) { feedback(error.message, true); return; }
  const transfer = new DataTransfer();
  transfer.items.add(file);
  uploadInput.files = transfer.files;
  uploadInput.dispatchEvent(new Event("change", { bubbles: true }));
});
uploadForm.addEventListener("submit", submitUpload);
window.addEventListener("classroom-language-change", () => { if (state.context && state.materials.length) render(); });
initialize();
