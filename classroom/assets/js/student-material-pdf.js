// Private, read-only PDF preview for the student material library.
const PDFJS_VERSION = "6.5.438";
const PDFJS_BASE = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/" + PDFJS_VERSION;
let enginePromise;
async function engine() {
  if (!enginePromise) enginePromise = import(PDFJS_BASE + "/pdf.min.mjs").then(pdfjs => {
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_BASE + "/pdf.worker.min.mjs";
    return pdfjs;
  }).catch(error => { enginePromise = null; throw error; });
  return enginePromise;
}
export function isPreviewablePdf(item) {
  return Boolean(item?.storage_path && (String(item.mime_type || "").split(";")[0].trim().toLowerCase() === "application/pdf" || /\.pdf$/i.test(item.file_name || "")));
}

export function createStudentPdfPreview({ dialog, loadFile, onRead, onDownload, translate, restoreFocus }) {
  const $ = id => dialog.querySelector("#" + id);
  const viewport = $("studentPdfViewport"), canvas = $("studentPdfCanvas");
  const prev = $("studentPdfPrev"), next = $("studentPdfNext"), zoomOut = $("studentPdfZoomOut"), zoomIn = $("studentPdfZoomIn");
  let item = null, pdf = null, loadingTask = null, renderTask = null, revision = 0, renderRevision = 0, page = 1, zoom = 1, status = "pdfLoading", shown = false, resizeTimer = null;
  function update() {
    const ready = Boolean(pdf);
    $("studentPdfPage").textContent = ready ? page + " / " + pdf.numPages : "—";
    $("studentPdfScale").textContent = Math.round(zoom * 100) + "%";
    canvas.setAttribute("aria-label", ready ? "PDF " + page + " / " + pdf.numPages : "PDF");
    prev.disabled = !ready || page <= 1;
    next.disabled = !ready || page >= pdf.numPages;
    zoomOut.disabled = !ready || zoom <= .75;
    zoomIn.disabled = !ready || zoom >= 2.5;
    const notice = $("studentPdfStatus");
    notice.hidden = !status;
    notice.textContent = status ? translate(status) : "";
    notice.dataset.state = status === "pdfError" ? "error" : "";
  }
  function clear() {
    revision++;
    renderRevision++;
    clearTimeout(resizeTimer);
    renderTask?.cancel();
    renderTask = null;
    const task = loadingTask, doc = pdf;
    loadingTask = null; pdf = null;
    if (task) Promise.resolve(task.destroy()).catch(() => {});
    else if (doc) Promise.resolve(doc.destroy()).catch(() => {});
    canvas.width = canvas.height = 0;
    canvas.hidden = true;
    item = null; page = 1; zoom = 1; shown = false;
  }
  async function render() {
    if (!pdf || !dialog.open) return;
    const active = pdf, token = ++renderRevision;
    const prior = renderTask;
    prior?.cancel();
    if (prior) await prior.promise.catch(() => {});
    if (token !== renderRevision || active !== pdf) return;
    try {
      const pdfPage = await active.getPage(page);
      if (token !== renderRevision || active !== pdf) return;
      const base = pdfPage.getViewport({scale:1});
      const fit = Math.max(120, viewport.clientWidth - 32) / base.width;
      const target = pdfPage.getViewport({scale:Math.min(1.6,fit)*zoom});
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(10000000/(target.width*target.height)));
      canvas.width = Math.max(1,Math.floor(target.width*ratio));
      canvas.height = Math.max(1,Math.floor(target.height*ratio));
      canvas.style.width = Math.floor(target.width) + "px";
      canvas.style.height = Math.floor(target.height) + "px";
      renderTask = pdfPage.render({canvasContext:canvas.getContext("2d",{alpha:false}),viewport:target,transform:[ratio,0,0,ratio,0,0]});
      await renderTask.promise;
      if (token !== renderRevision || active !== pdf || !dialog.open) return;
      canvas.hidden = false; status = ""; update();
      if (!shown) { shown = true; Promise.resolve(onRead(item)).catch(()=>{}); }
    } catch (error) {
      if (token !== renderRevision || active !== pdf) return;
      console.warn("PDF page preview failed",error?.name);
      canvas.hidden = true; status = "pdfError"; update();
    }
  }
  async function open(material) {
    if (!isPreviewablePdf(material)) return;
    clear();
    item = material;
    const token = revision;
    status = "pdfLoading"; $("studentPdfTitle").textContent = item.title || item.file_name || "PDF";
    if (!dialog.open) dialog.showModal();
    viewport.scrollTop = viewport.scrollLeft = 0; update(); $("studentPdfClose").focus();
    try {
      const [blob, pdfjs] = await Promise.all([loadFile(material),engine()]);
      if (token !== revision || !dialog.open) return;
      const data = new Uint8Array(await blob.arrayBuffer());
      if (token !== revision || !dialog.open) return;
      loadingTask = pdfjs.getDocument({data,isEvalSupported:false,enableXfa:false});
      const doc = await loadingTask.promise;
      if (token !== revision || !dialog.open) { await doc.destroy().catch(()=>{}); return; }
      pdf = doc; update(); await render();
    } catch (error) {
      if (token !== revision || !dialog.open) return;
      console.warn("PDF preview failed",error?.name);
      status = "pdfError"; update();
    }
  }
  function changePage(delta) { if (!pdf) return; page = Math.max(1,Math.min(pdf.numPages,page+delta)); viewport.scrollTop=0; update(); render(); }
  function changeZoom(delta) { if (!pdf) return; zoom=Math.max(.75,Math.min(2.5,zoom+delta)); update(); render(); }
  prev.addEventListener("click",()=>changePage(-1)); next.addEventListener("click",()=>changePage(1));
  zoomOut.addEventListener("click",()=>changeZoom(-.25)); zoomIn.addEventListener("click",()=>changeZoom(.25));
  $("studentPdfClose").addEventListener("click",()=>dialog.close());
  $("studentPdfDownload").addEventListener("click",async()=>{
    if(!item)return;
    const token=revision, button=$("studentPdfDownload");
    button.disabled=true;
    try { if(!await onDownload(item.id) && token===revision){status="actionError";update();} }
    finally {button.disabled=false;}
  });
  dialog.addEventListener("close",()=>{const id=item?.id;clear();restoreFocus(id);});
  const observer = new ResizeObserver(()=>{if(!dialog.open||!pdf)return;clearTimeout(resizeTimer);resizeTimer=setTimeout(render,120);});
  observer.observe(viewport);
  return {open, localize:update};
}
