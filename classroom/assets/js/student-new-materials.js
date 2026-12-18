import { supabase } from "./core/supabase-client.js";
import { escapeHtml as esc, safeExternalUrl } from "./core/security.js";
import { readPages } from "./core/query-pages.js";
import { createQueuedRefresh, bindRefreshLifecycle } from "./core/refresh-lifecycle.js?v=20261218-realtime1";
import { getStudentContext } from "./student-auth-context.js?v=20261218-membership1";
import { getMaterialReadIds, markMaterialRead, unreadTeacherMaterials } from "./student-material-reads.js?v=20261216-1";

const panel = document.getElementById("studentNewMaterials");
const title = document.getElementById("studentNewMaterialsTitle");
const list = document.getElementById("studentNewMaterialsList");
const count = document.getElementById("studentNewMaterialsCount");
const errorNode = document.getElementById("studentNewMaterialsError");
const copy = {
  en: {title:"New materials", empty:"No new materials", detail:"New materials from your teacher will appear here.", loading:"Loading materials …", error:"Could not update materials. Please try again.", open:"Open", download:"Download", all:"View all materials", fresh:"New"},
  no: {title:"Nye materialer", empty:"Ingen nye materialer", detail:"Nye materialer fra læreren vises her.", loading:"Laster materialer …", error:"Kunne ikke oppdatere materialene. Prøv igjen.", open:"Åpne", download:"Last ned", all:"Se alle materialer", fresh:"Ny"},
  uk: {title:"Нові матеріали", empty:"Немає нових матеріалів", detail:"Тут з’являться нові матеріали від викладача.", loading:"Завантаження матеріалів …", error:"Не вдалося оновити матеріали. Спробуйте ще раз.", open:"Відкрити", download:"Завантажити", all:"Усі матеріали", fresh:"Новий"},
  ru: {title:"Новые материалы", empty:"Нет новых материалов", detail:"Здесь появятся новые материалы от преподавателя.", loading:"Загрузка материалов …", error:"Не удалось обновить материалы. Попробуйте ещё раз.", open:"Открыть", download:"Скачать", all:"Все материалы", fresh:"Новый"}
};
const lang = () => copy[document.documentElement.lang] || copy.no;
const icon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5zM4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8m-8 4h6"/></svg>';
let context, items = [], loaded = false, failed = false;
let common;
const getCommon = () => common ||= import("./classroom-materials-common.js");
function render() {
  const t = lang();
  title.textContent = t.title;
  count.hidden = !loaded || !items.length;
  count.textContent = String(items.length);
  list.setAttribute("aria-busy", String(!loaded && !failed));
  errorNode.hidden = !failed;
  errorNode.textContent = t.error;
  if (!loaded) {
    list.innerHTML = failed ? "" : '<p class="student-new-materials-status">' + esc(t.loading) + '</p>';
    return;
  }
  if (!items.length) {
    list.innerHTML = '<div class="student-empty-state student-empty-state-compact"><span class="student-empty-icon">' + icon + '</span><strong>' + esc(t.empty) + '</strong><p>' + esc(t.detail) + '</p></div>';
    return;
  }
  list.innerHTML = '<div class="student-new-materials-rows">' + items.map(item => {
    const url = safeExternalUrl(item.external_url);
    const body = '<span class="student-new-material-icon">' + (commonIcons?.materialIcon(item.resource_type, item.subject, item.external_url) || icon) + '</span><span class="student-new-material-copy"><strong>' + esc(item.title) + '</strong><small>' + esc((item.file_name || (commonIcons?.materialTypeLabel(item.resource_type) || ""))) + '</small></span><span class="student-new-material-label">' + esc(t.fresh) + '</span>';
    return item.storage_path ? '<button type="button" class="student-new-material-row" data-material-file="' + esc(item.id) + '" aria-label="' + esc(t.download + ": " + item.title) + '">' + body + '</button>' :
      url ? '<a class="student-new-material-row" data-material-link="' + esc(item.id) + '" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="' + esc(t.open + ": " + item.title) + '">' + body + '</a>' :
      '<div class="student-new-material-row" aria-disabled="true">' + body + '</div>';
  }).join("") + '</div><a class="student-new-materials-all" href="./student-materials.html">' + esc(t.all) + '</a>';
}
let commonIcons;
const refresh = createQueuedRefresh(async () => {
  if (!context) return;
  try {
    const [materials, readIds] = await Promise.all([
      readPages(() => supabase.from("classroom_materials")
        .select("id,title,resource_type,subject,file_name,storage_path,external_url,uploader_role,is_published")
        .eq("studio_id",context.studioId).eq("uploader_role","teacher").eq("is_published",true)
        .order("created_at",{ascending:false}).order("id")),
      getMaterialReadIds(context)
    ]);
    items = unreadTeacherMaterials(materials, readIds);
    if (items.length) { try { commonIcons = await getCommon(); } catch { /* generic icon remains available */ } }
    loaded = true; failed = false;
  } catch (error) {
    failed = true;
    console.warn("Unread materials refresh failed", error?.message);
  }
  render();
});
async function openItem(id, file) {
  const item = items.find(entry => entry.id === id);
  if (!item) return;
  try {
    if (file) await (await getCommon()).downloadMaterialFile(item.storage_path,item.file_name);
    await markMaterialRead(context,item);
    items = items.filter(entry => entry.id !== id);
    failed = false; render();
    await refresh();
  } catch (error) {
    failed = true; errorNode.hidden = false; errorNode.textContent = lang().error;
    console.warn("Material open/read failed", error?.message);
  }
}
if (panel) {
  list.addEventListener("click", event => {
    const target = event.target.closest("[data-material-file],[data-material-link]");
    if (!target) return;
    if (target.dataset.materialFile) {
      target.disabled = true;
      openItem(target.dataset.materialFile,true).finally(() => { target.disabled = false; });
    } else openItem(target.dataset.materialLink,false);
  });
  window.addEventListener("classroom-language-change", render);
  render();
  getStudentContext().then(async value => {
    if (!value) return;
    context = value;
    const channel = supabase.channel("student-unread-materials:" + context.studentId)
      .on("postgres_changes",{event:"*",schema:"public",table:"classroom_materials",filter:"studio_id=eq."+context.studioId},refresh)
      .on("postgres_changes",{event:"*",schema:"public",table:"classroom_material_assignments",filter:"studio_id=eq."+context.studioId},refresh)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"student_material_reads",filter:"student_profile_id=eq."+context.studentId},refresh)
      .subscribe(status => { if(status==="SUBSCRIBED") refresh(); });
    bindRefreshLifecycle(supabase,channel,refresh);
    await refresh();
  }).catch(() => { failed = true;render(); });
}
