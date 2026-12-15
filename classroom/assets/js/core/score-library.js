// The same direct selection flow for saved PDF items and the native select.
export function renderScoreLibrary(root, materials, activeId="", pendingId="") {
  const select=root.getElementById("studio-material-select");
  if(!select)return;
  const doc=select.ownerDocument;
  select.replaceChildren(new Option("Velg noter …",""));
  for(const material of materials)select.add(new Option(material.title||material.file_name||"Noter",material.id));
  const selected=pendingId||activeId;
  select.value=materials.some(item=>item.id===selected)?selected:"";
  const count=root.getElementById("studio-material-count");
  if(count)count.textContent=materials.length+" PDF";
  const list=root.getElementById("studio-score-library-list");
  if(!list)return;
  list.replaceChildren();
  for(const material of materials){
    const button=doc.createElement("button");
    button.type="button";
    button.className="studio-score-library-item";
    button.dataset.scoreMaterialId=material.id;
    const title=doc.createElement("span");
    title.textContent=material.title||material.file_name||"Noter";
    const arrow=doc.createElement("span");
    arrow.className="studio-score-library-arrow";
    arrow.setAttribute("aria-hidden","true");
    arrow.textContent="↗";
    button.append(title,arrow);
    list.append(button);
  }
  list.hidden=!materials.length;
}
export function bindScoreLibrary(root,onOpen,listen) {
  const select=root.getElementById("studio-material-select");
  const list=root.getElementById("studio-score-library-list");
  const request=id=>{if(id)return onOpen(id);};
  listen(select,"change",()=>request(select.value));
  listen(list,"click",event=>{
    const button=event.target.closest?.("[data-score-material-id]");
    if(button&&list.contains(button))request(button.dataset.scoreMaterialId);
  });
  // Older room markup still supports the original Open control.
  listen(root.getElementById("studio-open-pdf"),"click",()=>request(select.value));
}
