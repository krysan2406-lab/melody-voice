// One preset contract for the live room. Cameras remain mounted in every layout.
export const WORKSPACE_LAYOUTS = Object.freeze({
  video: { video: true, resource: false, notes: false, piano: false, materials: false, label: "Samtale" },
  notes: { video: true, resource: false, notes: true, piano: false, materials: false, label: "Noter" },
  piano: { video: true, resource: false, notes: false, piano: true, materials: false, label: "Piano" },
  materials: { video: true, resource: false, notes: false, piano: false, materials: true, label: "Materiell" },
  "video-resource": { video: true, resource: true, notes: false, piano: false, materials: false, label: "Videoressurs" },
  "video-notes": { video: true, resource: true, notes: true, piano: false, materials: false, label: "Videoressurs + noter" },
  "video-piano": { video: true, resource: true, notes: false, piano: true, materials: false, label: "Videoressurs + piano" },
  "notes-piano": { video: true, resource: false, notes: true, piano: true, materials: false, label: "Noter + piano" }
});
export const WORKSPACE_MODE_LAYOUTS = Object.freeze({video:"video",piano:"piano",pdf:"notes",link:"video-resource"});
export const WORKSPACE_LAYOUT_IDS = new Set(Object.keys(WORKSPACE_LAYOUTS));
export function applyWorkspacePreset(layout, root=document) {
  if (!Object.hasOwn(WORKSPACE_LAYOUTS,layout)) return false;
  const config=WORKSPACE_LAYOUTS[layout];
  const get=id=>root.getElementById(id);
  const frame=get("lesson-workspace-frame"),container=get("jitsi-container"),panel=get("lesson-studio-workspace"),meetingGrid=get("meeting-grid"),content=get("workspace-content");
  if(!frame||!container||!panel||!meetingGrid||!content)return false;
  const changed=frame.dataset.layout!==layout;
  frame.dataset.layout=layout;
  frame.dataset.videoVisible="true";
  frame.dataset.mode=layout==="video"?"video":"layout";
  frame.classList.remove("workspace-layout-no-video");
  container.dataset.layout=layout;
  container.dataset.videoVisible="true";
  content.hidden=false;
  panel.dataset.panel=layout;
  panel.hidden=layout==="video";
  meetingGrid.hidden=false;
  const videoStage=root.querySelector(".video-stage");if(videoStage)videoStage.hidden=false;
  for(const [id,visible] of [
    ["studio-score-panel",config.notes],
    ["studio-piano-panel",config.piano],
    ["studio-link-panel",config.resource||config.materials]
  ]){
    const tool=get(id);
    tool.hidden=!visible;
    tool.inert=!visible;
  }
  const resourcePanel=get("studio-link-panel");
  resourcePanel.dataset.resourceView=config.resource?"video":config.materials?"materials":"none";
  for(const node of resourcePanel.querySelectorAll("[data-material-library-only]")){
    node.hidden=!config.materials;
    node.inert=!config.materials;
  }
  if(changed){content.scrollTop=0;panel.scrollTop=0;}
  const title=get("workspace-panel-title");if(title)title.textContent=config.label;
  const splitter=get("workspace-splitter");if(splitter)splitter.hidden=true;
  const returnButton=panel.querySelector(".studio-return-video");if(returnButton)returnButton.hidden=true;
  for(const button of root.querySelectorAll(".lesson-toolbar-tool[data-room-mode]")){
    const active=(button.dataset.roomMode==="video"&&layout==="video")||(button.dataset.roomMode==="pdf"&&config.notes)||(button.dataset.roomMode==="piano"&&config.piano)||(button.dataset.roomMode==="link"&&(config.materials||config.resource));
    button.classList.toggle("is-active",active);button.setAttribute("aria-pressed",String(active));
  }
  for(const button of root.querySelectorAll("[data-workspace-layout]")){
    const active=button.dataset.workspaceLayout===layout;
    button.classList.toggle("is-selected",active);button.setAttribute("aria-pressed",String(active));
  }
  return true;
}

export function bindWorkspaceLayoutMenu({ root=document, canChange, onChange }) {
  const menu=root.getElementById("workspace-layout-menu"),toggle=root.getElementById("workspace-layout-toggle");
  if(!menu||!toggle)return ()=>{};
  const controller=new AbortController(),options={signal:controller.signal};
  const close=(focus=false)=>{
    menu.hidden=true;toggle.setAttribute("aria-expanded","false");
    if(focus&&!toggle.disabled)toggle.focus({preventScroll:true});
  };
  toggle.addEventListener("click",()=>{
    if(toggle.disabled||!canChange())return;
    if(!menu.hidden){close();return;}
    menu.hidden=false;toggle.setAttribute("aria-expanded","true");
    menu.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  },options);
  menu.addEventListener("click",event=>{
    const button=event.target.closest?.("[data-workspace-layout]");
    if(!button||!menu.contains(button)||!canChange())return;
    if(onChange(button.dataset.workspaceLayout)!==false)close(true);
  },options);
  root.addEventListener("click",event=>{
    if(!event.target.closest?.("#workspace-layout-picker, #workspace-layout-menu"))close();
  },options);
  root.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&!menu.hidden){event.preventDefault();close(true);}
  },options);
  return ()=>controller.abort();
}

export function bindRoomDeviceMenu(root=document){
  const menu=root.getElementById("room-device-settings");
  if(!menu)return ()=>{};
  const controller=new AbortController(),options={signal:controller.signal};
  root.addEventListener("click",event=>{if(menu.open&&!menu.contains(event.target))menu.open=false;},options);
  root.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&menu.open){menu.open=false;menu.querySelector("summary")?.focus({preventScroll:true});event.preventDefault();}
  },options);
  return ()=>{menu.open=false;controller.abort();};
}
