import { escapeHtml as esc, safeExternalUrl } from "./core/security.js";
import { bindRefreshLifecycle } from "./core/refresh-lifecycle.js?v=20261218-realtime1";
import { createRealtimeStatusHandler } from "./core/realtime-status.js";
import { readPages } from "./core/query-pages.js";
import { getMaterialReadIds, markMaterialRead, isTeacherMaterial } from "./student-material-reads.js?v=20261216-1";
import { supabase } from "./core/supabase-client.js";
import { createStudentPdfPreview, isPreviewablePdf } from "./student-material-pdf.js?v=20261217-pdf1";
import { getStudentContext } from "./student-auth-context.js?v=20261218-membership1";
import {
  createMaterialId, makeMaterialStoragePath, inspectMaterialFile,
  uploadMaterialFile, downloadMaterialFile, formatMaterialSize,
  materialTypeLabel, materialIcon
} from "./classroom-materials-common.js";

const $ = (id) => document.getElementById(id);
const state = { context: null, materials: [], readIds: null, channel: null, loading: false, refreshPending: false, ready: false, loadError: false, uploading: false, filter: "all", query: "", sort: "newest" };
const copy = {
  en: {"preview":"Open PDF","pdfLoading":"Opening PDF …","pdfError":"Could not open the PDF. Try again or download the file.","pdfPrev":"Previous page","pdfNext":"Next page","pdfZoomOut":"Zoom out","pdfZoomIn":"Zoom in","title":"My materials","add":"Add material","all":"All","teacher":"From your teacher","own":"My files","newOnly":"New","search":"Search materials","filter":"Filter materials","sort":"Sort materials","newest":"Newest first","oldest":"Oldest first","alphabetical":"Name A–Z","material":"Material","source":"Source","date":"Date","new":"New","sent":"Sent","reviewed":"Seen by teacher","download":"Download","open":"Open link","unavailable":"Unavailable","loading":"Loading materials …","loadError":"Could not load materials. Please try again.","readError":"Could not load read status.","empty":"No materials yet.","noResults":"No materials match your filters.","noNew":"No new materials.","voice":"Voice","piano":"Piano","music":"Music","subject":"Subject","name":"Title","comment":"Comment for your teacher","namePlaceholder":"For example: practice recording","commentPlaceholder":"What would you like your teacher to review?","choose":"Choose a file or drag it here","formats":"PDF, Office, MusicXML, MuseScore, Sibelius, MIDI, audio, video, images and ZIP · up to 50 MB","send":"Send to teacher","privacy":"The file is shared only with your teacher.","close":"Close","selectFile":"Choose a file before sending.","ready":"Ready to upload.","register":"Registering file …","upload":"Uploading file …","success":"The file has been sent to your teacher.","saveError":"Could not save read status.","actionError":"Something went wrong. Please try again.","fileError":"The file is empty, too large, or has an unsupported format."},
  no: { preview:"Åpne PDF",pdfLoading:"Åpner PDF …",pdfError:"Kunne ikke vise PDF-en. Prøv igjen eller last ned filen.",pdfPrev:"Forrige side",pdfNext:"Neste side",pdfZoomOut:"Zoom ut",pdfZoomIn:"Zoom inn",title:"Mitt materiell",add:"Legg til materiell",all:"Alle",teacher:"Fra læreren",own:"Mine filer",newOnly:"Nye",search:"Søk i materiell",filter:"Filtrer materialer",sort:"Sorter materialer",newest:"Nyeste først",oldest:"Eldste først",alphabetical:"Navn A–Å",material:"Materiell",source:"Kilde",date:"Dato",new:"Ny",sent:"Sendt",reviewed:"Sett av læreren",download:"Last ned",open:"Åpne lenke",unavailable:"Ikke tilgjengelig",loading:"Laster materialer …",loadError:"Kunne ikke hente materialene. Prøv igjen.",readError:"Kunne ikke hente lesestatus.",empty:"Ingen materialer ennå.",noResults:"Ingen materialer samsvarer med valgene dine.",noNew:"Ingen nye materialer.",voice:"Vokal",piano:"Piano",music:"Musikk",subject:"Fag",name:"Tittel",comment:"Kommentar til læreren",namePlaceholder:"For eksempel: Øvingsopptak uke 2",commentPlaceholder:"Hva ønsker du at læreren skal se på?",choose:"Velg en fil eller dra den hit",formats:"PDF, Office, MusicXML, MuseScore, Sibelius, MIDI, lyd, video, bilder og ZIP · maks 50 MB",send:"Send til læreren",privacy:"Filen deles bare med læreren din.",close:"Lukk",selectFile:"Velg en fil før du sender den.",ready:"Klar til opplasting.",register:"Registrerer filen …",upload:"Laster opp filen …",success:"Filen er sendt til læreren.",saveError:"Kunne ikke lagre lesestatus.",actionError:"Handlingen mislyktes. Prøv igjen.",fileError:"Filen er tom, for stor eller har et format som ikke støttes." },
  uk: { preview:"Відкрити PDF",pdfLoading:"Відкриття PDF …",pdfError:"Не вдалося відкрити PDF. Спробуйте ще раз або завантажте файл.",pdfPrev:"Попередня сторінка",pdfNext:"Наступна сторінка",pdfZoomOut:"Зменшити масштаб",pdfZoomIn:"Збільшити масштаб",title:"Мої матеріали",add:"Додати матеріал",all:"Усі",teacher:"Від викладача",own:"Мої файли",newOnly:"Нові",search:"Пошук матеріалів",filter:"Фільтрувати матеріали",sort:"Сортувати матеріали",newest:"Спочатку нові",oldest:"Спочатку старі",alphabetical:"За назвою",material:"Матеріал",source:"Джерело",date:"Дата",new:"Новий",sent:"Надіслано",reviewed:"Переглянуто викладачем",download:"Завантажити",open:"Відкрити посилання",unavailable:"Недоступно",loading:"Завантаження матеріалів …",loadError:"Не вдалося отримати матеріали. Спробуйте ще раз.",readError:"Не вдалося отримати статус перегляду.",empty:"Матеріалів поки немає.",noResults:"Немає матеріалів за вибраними параметрами.",noNew:"Немає нових матеріалів.",voice:"Вокал",piano:"Піаніно",music:"Музика",subject:"Предмет",name:"Назва",comment:"Коментар для викладача",namePlaceholder:"Наприклад: запис вправи",commentPlaceholder:"Що має переглянути викладач?",choose:"Оберіть файл або перетягніть його сюди",formats:"PDF, Office, MusicXML, MuseScore, Sibelius, MIDI, аудіо, відео, зображення та ZIP · до 50 МБ",send:"Надіслати викладачу",privacy:"Файл доступний лише вам і викладачу.",close:"Закрити",selectFile:"Спочатку оберіть файл.",ready:"Готово до завантаження.",register:"Реєстрація файла …",upload:"Завантаження файла …",success:"Файл надіслано викладачу.",saveError:"Не вдалося зберегти статус перегляду.",actionError:"Не вдалося виконати дію. Спробуйте ще раз.",fileError:"Файл порожній, завеликий або має непідтримуваний формат." },
  ru: { preview:"Открыть PDF",pdfLoading:"Открытие PDF …",pdfError:"Не удалось открыть PDF. Попробуйте ещё раз или скачайте файл.",pdfPrev:"Предыдущая страница",pdfNext:"Следующая страница",pdfZoomOut:"Уменьшить масштаб",pdfZoomIn:"Увеличить масштаб",title:"Мои материалы",add:"Добавить материал",all:"Все",teacher:"От преподавателя",own:"Мои файлы",newOnly:"Новые",search:"Поиск материалов",filter:"Фильтровать материалы",sort:"Сортировать материалы",newest:"Сначала новые",oldest:"Сначала старые",alphabetical:"По названию",material:"Материал",source:"Источник",date:"Дата",new:"Новый",sent:"Отправлено",reviewed:"Просмотрено преподавателем",download:"Скачать",open:"Открыть ссылку",unavailable:"Недоступно",loading:"Загрузка материалов …",loadError:"Не удалось получить материалы. Попробуйте ещё раз.",readError:"Не удалось получить статус просмотра.",empty:"Материалов пока нет.",noResults:"Нет материалов по выбранным параметрам.",noNew:"Нет новых материалов.",voice:"Вокал",piano:"Пианино",music:"Музыка",subject:"Предмет",name:"Название",comment:"Комментарий преподавателю",namePlaceholder:"Например: запись упражнения",commentPlaceholder:"Что должен просмотреть преподаватель?",choose:"Выберите файл или перетащите его сюда",formats:"PDF, Office, MusicXML, MuseScore, Sibelius, MIDI, аудио, видео, изображения и ZIP · до 50 МБ",send:"Отправить преподавателю",privacy:"Файл доступен только вам и преподавателю.",close:"Закрыть",selectFile:"Сначала выберите файл.",ready:"Готово к загрузке.",register:"Регистрация файла …",upload:"Загрузка файла …",success:"Файл отправлен преподавателю.",saveError:"Не удалось сохранить статус просмотра.",actionError:"Не удалось выполнить действие. Попробуйте ещё раз.",fileError:"Файл пустой, слишком большой или имеет неподдерживаемый формат." }
};
const language = () => document.documentElement.lang.split("-")[0];
const locale = () => ({uk:"uk-UA",ru:"ru-RU",no:"nb-NO",en:"en-GB"})[language()] || "nb-NO";
const t = () => copy[language()] || copy.no;
const typeNames = {
  en:{document:"Document",sheet_music:"Sheet music",audio:"Audio",video:"Video",image:"Image",midi:"MIDI",archive:"Archive",exercise:"Exercise",link:"Link",other:"Other"},
  uk:{document:"Документ",sheet_music:"Ноти",audio:"Аудіо",video:"Відео",image:"Зображення",midi:"MIDI",archive:"Архів",exercise:"Вправа",link:"Посилання",other:"Інше"},
  ru:{document:"Документ",sheet_music:"Ноты",audio:"Аудио",video:"Видео",image:"Изображение",midi:"MIDI",archive:"Архив",exercise:"Упражнение",link:"Ссылка",other:"Другое"}
};
const typeLabel = item => typeNames[language()]?.[item.resource_type] || materialTypeLabel(item.resource_type);
const subjectLabel = item => t()[item.subject] || t().music;
const isOwn = item => item.uploader_role === "student" && item.student_profile_id === state.context?.studentId;
const isNew = item => isTeacherMaterial(item) && state.readIds !== null && !state.readIds.has(item.id);
const icon = (path) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
const previewIcon = icon('<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.5"/>');
const downloadIcon = icon('<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>');
const openIcon = icon('<path d="M14 4h6v6m0-6-9 9M10 5H4v15h15v-6"/>');
function dateLabel(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.valueOf()) ? date.toLocaleDateString(locale(),{day:"numeric",month:"short",year:"numeric"}) : "—";
}
let lastFeedback = {key:"privacy",error:false,suffix:""};
let lastLibraryFeedback = null;
function feedback(key,error=false,suffix="") {
  lastFeedback={key,error,suffix};
  const node = $("studentUploadFeedback");
  node.textContent = (t()[key] || key) + suffix;
  node.dataset.state = error ? "error" : "success";
}
function libraryFeedback(key,error=false) {
  lastLibraryFeedback = key ? {key,error} : null;
  const node = $("studentLibraryFeedback");
  node.hidden = !key;
  node.textContent = key ? t()[key] : "";
  node.dataset.state = error ? "error" : "success";
}
function fileLabel() {
  const file = $("studentMaterialFile").files?.[0];
  $("studentUploadFileName").textContent = file ? file.name + " · " + formatMaterialSize(file.size) : t().choose;
}
function localize() {
  document.querySelectorAll("[data-library-text]").forEach(node => {node.textContent=t()[node.dataset.libraryText] || node.textContent;});
  $("materials").setAttribute("aria-label",t().title);
  document.querySelector(".student-library-filters").setAttribute("aria-label",t().filter);
  $("studentLibrarySearch").placeholder=t().search;
  $("studentLibrarySearch").setAttribute("aria-label",t().search);
  $("studentLibrarySort").setAttribute("aria-label",t().sort);
  $("studentCloseUpload").setAttribute("aria-label",t().close);
  for(const [id,key] of Object.entries({studentPdfClose:"close",studentPdfPrev:"pdfPrev",studentPdfNext:"pdfNext",studentPdfZoomOut:"pdfZoomOut",studentPdfZoomIn:"pdfZoomIn"})) $(id).setAttribute("aria-label",t()[key]);
  pdfPreview.localize();
  const form = $("studentMaterialUploadForm");
  form.elements.title.placeholder=t().namePlaceholder;
  form.elements.comment.placeholder=t().commentPlaceholder;
  document.title=t().title+" | Melody Voice Classroom";
  fileLabel();
  feedback(lastFeedback.key,lastFeedback.error,lastFeedback.suffix);
  if(lastLibraryFeedback) libraryFeedback(lastLibraryFeedback.key,lastLibraryFeedback.error);
}
function render() {
  const feed = $("studentMaterialFeed"), empty = $("studentMaterialEmpty"), count = $("studentMaterialCount");
  const all = state.materials.filter(item => isTeacherMaterial(item) || isOwn(item));
  const query = state.query.trim().toLocaleLowerCase(locale());
  const visible = all.filter(item => {
    if(state.filter === "teacher" && !isTeacherMaterial(item)) return false;
    if(state.filter === "own" && !isOwn(item)) return false;
    if(state.filter === "new" && !isNew(item)) return false;
    return !query || [item.title,item.file_name,item.description,item.category,subjectLabel(item),typeLabel(item),isOwn(item)?t().own:t().teacher].some(value=>String(value||"").toLocaleLowerCase(locale()).includes(query));
  }).sort((a,b) => {
    const delta = (Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0);
    return (state.sort==="name" ? String(a.title||"").localeCompare(String(b.title||""),locale()) : state.sort==="oldest" ? -delta : delta) || String(a.id).localeCompare(String(b.id));
  });
  document.querySelectorAll("[data-library-filter]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.libraryFilter===state.filter)));
  feed.setAttribute("aria-busy",String(!state.ready&&!state.loadError));
  $("studentLibraryColumns").hidden=!visible.length;
  count.textContent=state.ready ? ({uk:"Матеріалів: ",ru:"Материалов: ",no:"Materialer: ",en:"Materials: "}[language()]||"Materialer: ") + (visible.length===all.length ? String(all.length) : visible.length+" / "+all.length) : "";
  feed.innerHTML=visible.map(item => {
    const own=isOwn(item), url=safeExternalUrl(item.external_url), fresh=isNew(item);
    const meta=[subjectLabel(item),typeLabel(item),item.category,item.file_size_bytes?formatMaterialSize(item.file_size_bytes):""].filter(Boolean).join(" · ");
    const description=[item.file_name,item.description].filter(Boolean).join(" · ");
    const preview=isPreviewablePdf(item);
    const actionLabel=preview?t().preview:item.storage_path?t().download:url?t().open:t().unavailable;
    const actionContent=(preview?previewIcon:item.storage_path?downloadIcon:url?openIcon:"")+'<span>'+esc(actionLabel)+'</span>';
    const action=item.storage_path
      ? '<button class="student-library-action" type="button" '+(preview?"data-student-material-preview":"data-student-material-download")+'="'+esc(item.id)+'" aria-label="'+esc(actionLabel+": "+item.title)+'">'+actionContent+'</button>'
      : url ? '<a class="student-library-action" data-student-material-link="'+esc(item.id)+'" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="'+esc(actionLabel+": "+item.title)+'">'+actionContent+'</a>'
      : '<span class="student-library-unavailable">'+esc(actionLabel)+'</span>';
    return '<article class="student-library-row'+(fresh?' is-unread':'')+'" data-material-id="'+esc(item.id)+'"><div class="student-library-file"><span class="student-library-icon">'+materialIcon(item.resource_type,item.subject,item.external_url)+'</span><div class="student-library-file-copy"><div class="student-library-file-title"><strong title="'+esc(item.title)+'">'+esc(item.title)+'</strong>'+(fresh?'<span class="student-material-unread">'+esc(t().new)+'</span>':'')+'</div><small>'+esc(meta)+'</small>'+(description?'<small class="student-library-description" title="'+esc(description)+'">'+esc(description)+'</small>':'')+'</div></div><div class="student-library-source"><span>'+esc(own?t().own:t().teacher)+'</span>'+(own?'<small>'+esc(item.reviewed_at?t().reviewed:t().sent)+'</small>':'')+'</div><time class="student-library-date" datetime="'+esc(item.created_at||"")+'">'+esc(dateLabel(item.created_at))+'</time><div class="student-library-action-cell">'+action+'</div></article>';
  }).join("");
  feed.hidden=!visible.length;
  empty.hidden=visible.length>0;
  $("studentMaterialEmptyText").textContent=state.loadError&&!state.ready?t().loadError:!state.ready?t().loading:state.filter==="new"&&state.readIds===null?t().readError:state.filter==="new"&&!query?t().noNew:all.length?t().noResults:t().empty;
}
async function recordRead(item) {
  if (!isTeacherMaterial(item) || state.readIds?.has(item.id)) return;
  try {
    await markMaterialRead(state.context, item);
    if (state.readIds) {state.readIds.add(item.id);render();} else await loadMaterials();
  } catch (error) {
    console.warn("Could not save material read status", error?.message);
    libraryFeedback("saveError", true);
  }
}
async function download(id) {
  const item = state.materials.find((entry) => entry.id === id);
  if (!item?.storage_path) return false;
  try { await downloadMaterialFile(item.storage_path, item.file_name); await recordRead(item); return true; }
  catch (error) { console.warn("Material download failed",error?.message); libraryFeedback("actionError",true); return false; }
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
      state.ready=true;state.loadError=false;
      if(lastLibraryFeedback?.key==="loadError") libraryFeedback(null);
      if(state.readIds===null) libraryFeedback("readError",true);
      else if(lastLibraryFeedback?.key==="readError") libraryFeedback(null);
      render();
    } while (state.refreshPending);
  } catch (error) {
    console.error("Could not load synchronized student materials", { message: error?.message || "Unknown error", code: error?.code || null });
    state.loadError=true;libraryFeedback("loadError",true);render();
  } finally {
    state.loading = false;
  }
}
async function submitUpload(event) {
  event.preventDefault();
  if (!state.context || state.uploading) return;
  const form = $("studentMaterialUploadForm");
  const input = $("studentMaterialFile");
  const file = input.files?.[0];
  const button = form.querySelector('button[type="submit"]');
  if (!file) { feedback("selectFile", true); return; }
  let details;
  try { details = inspectMaterialFile(file); }
  catch (error) { feedback("fileError", true); return; }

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

  if(!item.title){form.elements.title.focus();return;}
  state.uploading=true;
  button.disabled = true;
  $("studentCloseUpload").disabled=true;
  feedback("register");
  try {
    const { error: insertError } = await supabase.from("classroom_materials").insert(item);
    if (insertError) throw insertError;
    try {
      await uploadMaterialFile(file, storagePath, (percent) => feedback("upload", false, " " + percent + " %"));
    } catch (uploadError) {
      await supabase.from("classroom_materials").delete().eq("id", materialId);
      throw uploadError;
    }
    form.reset();
    fileLabel();
    feedback("privacy");
    state.filter="all";state.sort="newest";state.query="";
    $("studentLibrarySort").value="newest";$("studentLibrarySearch").value="";$("dashboardSearch").value="";
    libraryFeedback("success");
    $("studentUploadDialog").close();
    await loadMaterials();
  } catch (error) {
    console.error("Student material upload failed", { message: error?.message || "Unknown error", code: error?.code || null });
    feedback("actionError",true);
  } finally {
    state.uploading=false;
    button.disabled = false;
    $("studentCloseUpload").disabled=false;
  }
}
async function initialize() {
  try {
    state.context = await getStudentContext();
    if (!state.context) return;
    $("studentOpenUpload").disabled=false;
    await loadMaterials();
    state.channel = supabase.channel("student-materials:" + state.context.studentId)
      .on("postgres_changes", { event: "*", schema: "public", table: "classroom_materials", filter: "studio_id=eq." + state.context.studioId }, loadMaterials)
      .on("postgres_changes", { event: "*", schema: "public", table: "classroom_material_assignments", filter: "studio_id=eq." + state.context.studioId }, loadMaterials)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "student_material_reads", filter: "student_profile_id=eq." + state.context.studentId }, loadMaterials)
      .subscribe(createRealtimeStatusHandler({
        onConnected: () => loadMaterials().catch(error => console.warn("Student materials reconnect refresh failed", { message: error?.message })),
        onDisconnected: ({ status }) => console.warn("Student materials realtime sync interrupted", { status })
      }));
    bindRefreshLifecycle(supabase, state.channel, loadMaterials, {
      onOffline: () => console.warn("Student materials sync paused: browser offline"),
      onOnline: () => console.info("Student materials sync resuming after network recovery")
    });
  } catch (error) {
    console.error("Student materials initialization failed", { message: error?.message || "Unknown error", code: error?.code || null });
    state.loadError=true;libraryFeedback("loadError",true);render();
  }
}

const pdfPreview = createStudentPdfPreview({
  dialog:$("studentPdfDialog"), translate:key=>t()[key]||key,
  loadFile:async item=>{
    const {data,error}=await supabase.storage.from("classroom-materials").download(item.storage_path);
    if(error||!data)throw error||new Error("PDF not found");
    return data;
  },
  onRead:recordRead, onDownload:download,
  restoreFocus:id=>{
    const button=[...$("studentMaterialFeed").querySelectorAll("[data-student-material-preview]")].find(node=>node.dataset.studentMaterialPreview===id);
    (button||$("studentLibrarySearch")).focus();
  }
});
const uploadForm = $("studentMaterialUploadForm");
const uploadInput = $("studentMaterialFile");
const uploadDrop = document.querySelector(".student-upload-drop");
const dialog = $("studentUploadDialog");
$("studentOpenUpload").addEventListener("click",()=>dialog.showModal());
$("studentCloseUpload").addEventListener("click",()=>{if(!state.uploading)dialog.close();});
dialog.addEventListener("cancel",event=>{if(state.uploading)event.preventDefault();});
dialog.addEventListener("close",()=>{$("studentOpenUpload").focus();});
document.querySelectorAll("[data-library-filter]").forEach(button=>button.addEventListener("click",()=>{state.filter=button.dataset.libraryFilter;render();}));
for(const search of [$("studentLibrarySearch"),$("dashboardSearch")]){
  search.addEventListener("input",()=>{state.query=search.value;$("studentLibrarySearch").value=state.query;$("dashboardSearch").value=state.query;render();});
}
$("studentLibrarySort").addEventListener("change",event=>{state.sort=event.target.value;render();});
$("studentMaterialFeed").addEventListener("click",event=>{
  const preview=event.target.closest("[data-student-material-preview]");
  if(preview){const item=state.materials.find(entry=>entry.id===preview.dataset.studentMaterialPreview);if(item)pdfPreview.open(item);return;}
  const button=event.target.closest("[data-student-material-download]");
  const link=event.target.closest("[data-student-material-link]");
  if(button){button.disabled=true;download(button.dataset.studentMaterialDownload).finally(()=>{button.disabled=false;});}
  else if(link)recordRead(state.materials.find(item=>item.id===link.dataset.studentMaterialLink));
});
uploadInput.addEventListener("change", () => {
  if(state.uploading)return;
  const file = uploadInput.files?.[0];
  fileLabel();
  if (file) {
    try {
      inspectMaterialFile(file);
      if(!uploadForm.elements.title.value.trim())uploadForm.elements.title.value=file.name.replace(/\.[^.]+$/,"").slice(0,90);
      feedback("ready");
    } catch { feedback("fileError", true); }
  }
});
uploadDrop.addEventListener("dragover", event => {event.preventDefault();if(!state.uploading)uploadDrop.classList.add("is-dragging");});
uploadDrop.addEventListener("dragleave", () => uploadDrop.classList.remove("is-dragging"));
uploadDrop.addEventListener("drop", event => {
  event.preventDefault();
  uploadDrop.classList.remove("is-dragging");
  if(state.uploading)return;
  const file=event.dataTransfer?.files?.[0];
  if(!file)return;
  try {inspectMaterialFile(file);} catch {feedback("fileError",true);return;}
  const transfer=new DataTransfer();transfer.items.add(file);uploadInput.files=transfer.files;
  uploadInput.dispatchEvent(new Event("change",{bubbles:true}));
});
uploadForm.addEventListener("submit",submitUpload);
window.addEventListener("classroom-language-change",()=>{localize();render();});
localize();render();initialize();
