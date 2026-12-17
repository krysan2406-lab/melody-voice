import {supabase} from "./core/supabase-client.js";
import {guides,localeFor,tourCopy,normalizeProgress,terminal,placement} from "./core/onboarding-content.js?v=20261217-tour2";

const root=document.documentElement;
const pageRole=document.body.dataset.onboardingRole;
const roomButton=document.querySelector("[data-onboarding-room]");
const replayLink=document.querySelector("[data-onboarding-replay]");
const lang=()=>localeFor(root.lang);
const copy=()=>tourCopy(root.lang);
const text=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value;if(cls)n.className=cls;return n;};
const button=(value,cls,fn)=>{const n=text("button",value,cls);n.type="button";n.addEventListener("click",fn);return n;};
const reduce=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
let controller=null,ready=false;
function storageGet(key){try{return JSON.parse(localStorage.getItem(key)||"null");}catch{return null;}}
function storageSet(key,value){try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
function userGuide(userId,role){
 const guide=guides[role], key="melodyVoiceOnboardingPending:"+userId+":"+guide.id;
 let progress={status:"in_progress",step:0},queue=Promise.resolve(),pending=null,dialog=null,spot=null,card=null,focusBefore=null,mobileOpened=false,frame=0,closing=false,saveNotice="";
 const isRoom=role.startsWith("room-");
 const menu=()=>document.querySelector(".mobile-menu");
 const waitForLayout=()=>new Promise(resolve=>setTimeout(resolve,reduce()?0:320));
 function persist(status,step){
  progress=normalizeProgress({status,step},guide.steps.length);
  const row={user_id:userId,tour_id:guide.id,...progress};
  pending=row;const stored=storageSet(key,row);
  queue=queue.catch(()=>{}).then(async()=>{
   try{
    const {error}=await supabase.from("classroom_onboarding_progress").upsert(row,{onConflict:"user_id,tour_id"});
    if(error)throw error;
    if(pending===row){pending=null;storageSet(key,null);saveNotice="";}
   }catch(error){
    console.warn("Guide progress sync unavailable",error?.code||error?.message);
    if(pending===row)saveNotice=stored?copy().saved:copy().later;
   }
  });
  return queue;
 }
 async function load(){
  const cached=storageGet(key);
  try{
   const {data,error}=await supabase.from("classroom_onboarding_progress").select("step,status").eq("user_id",userId).eq("tour_id",guide.id).maybeSingle();
   if(error)throw error;
   progress=normalizeProgress(data,guide.steps.length);
   // A terminal state from another device wins over an unfinished offline step.
   if(cached && (!terminal(progress.status)||terminal(cached.status))){
    await persist(cached.status,cached.step);
   }else if(cached)storageSet(key,null);
   return true;
  }catch(error){
   if(cached){progress=normalizeProgress(cached,guide.steps.length);return true;}
   console.warn("Guide status unavailable",error?.code||error?.message);return false;
  }
 }
 function findTarget(){
  const s=guide.steps[progress.step-1];if(!s)return null;
  return [...document.querySelectorAll(s.selector)].find(n=>{const r=n.getBoundingClientRect();const css=getComputedStyle(n);return r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight&&css.visibility!=="hidden"&&css.display!=="none";})||null;
 }
 function recalc(){
  if(!dialog?.open||!card)return;
  const target=findTarget(),w=innerWidth,h=innerHeight;
  let rect=null;
  if(target){
   const r=target.getBoundingClientRect(),left=Math.max(4,r.left-4),top=Math.max(4,r.top-4),right=Math.min(w-4,r.right+4),bottom=Math.min(h-4,r.bottom+4);
   rect={left,top,right,bottom,width:right-left,height:bottom-top};
   Object.assign(spot.style,{left:left+"px",top:top+"px",width:rect.width+"px",height:rect.height+"px"});
  }
  spot.hidden=!rect;
  dialog.classList.toggle("mv-tour-no-target",!rect);
  const size=card.getBoundingClientRect();
  const pos=placement(rect,{width:w,height:h},{width:size.width,height:size.height});
  card.style.left=pos.left+"px";card.style.top=pos.top+"px";
 }
 function schedulePosition(){cancelAnimationFrame(frame);frame=requestAnimationFrame(recalc);}
 async function reveal(){
  if(!dialog?.open||!progress.step)return;
  if(!isRoom&&matchMedia("(max-width:720px)").matches&&menu()?.getAttribute("aria-expanded")!=="true"){
   menu()?.click();mobileOpened=true;await waitForLayout();
  }
  if(!dialog?.open||!progress.step||closing)return;
  const s=guide.steps[progress.step-1];
  const all=[...document.querySelectorAll(s.selector)];
  const target=findTarget()||all.find(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=="hidden");
  if(target){const r=target.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight)target.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});}
  schedulePosition();
 }
 function resize(){schedulePosition();void reveal();}
 function draw(){
  if(!dialog?.open)return;
  const c=copy(),n=progress.step,step=guide.steps[n-1],content=step?.[lang()];
  const panel=text("div","","mv-tour-inner");
  const head=text("div","","mv-tour-head");
  head.append(text("span",n? n+" / "+guide.steps.length : "", "mv-tour-count"));
  const close=button("×","mv-tour-close",()=>closeTour("in_progress"));close.setAttribute("aria-label",c.later);close.title=c.later;head.append(close);
  const h=text("h2",content?.[0]||c.welcome,"mv-tour-title");h.id="mv-tour-title";h.tabIndex=-1;
  const body=text("p",content?.[1]||(isRoom?c.room:c[role]),"mv-tour-copy");body.id="mv-tour-description";
  panel.append(head,h,body);
  if(n){const bar=text("div","","mv-tour-progress");bar.setAttribute("aria-hidden","true");for(let i=1;i<=guide.steps.length;i++){const mark=text("span","");mark.classList.toggle("is-done",i<=n);bar.append(mark);}panel.append(bar);}
  const controls=text("div","","mv-tour-actions");
  if(n)controls.append(button(c.back,"mv-tour-secondary",()=>go(n-1)));
  const main=button(n===0?c.start:n===guide.steps.length?c.done:c.next,"mv-tour-primary",()=>n===guide.steps.length?closeTour("completed"):go(n+1));
  controls.append(main);panel.append(controls);
  panel.append(button(c.skip,"mv-tour-skip",()=>closeTour("skipped")));
  if(saveNotice){const note=text("p",saveNotice,"mv-tour-notice");note.setAttribute("role","status");panel.append(note);}
  card.replaceChildren(panel);
  h.focus({preventScroll:true});
  recalc();void reveal();
 }
 function go(step){void persist("in_progress",step);draw();}
 function cleanup(){
  cancelAnimationFrame(frame);window.removeEventListener("resize",resize);window.removeEventListener("scroll",schedulePosition,true);
  if(mobileOpened&&menu()?.getAttribute("aria-expanded")==="true")menu().click();mobileOpened=false;
  dialog?.remove();dialog=null;card=null;spot=null;root.classList.remove("mv-tour-active");
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});
  closing=false;
 }
 function closeTour(status){
  if(!dialog?.open||closing)return;closing=true;void persist(status,progress.step);
  dialog.classList.add("mv-tour-exit");
  const current=dialog;
  setTimeout(()=>{if(current.open)current.close();cleanup();},reduce()?0:160);
 }
 function open(restart=false){
  if(dialog?.open)return;
  if(restart){void persist("in_progress",0);}
  focusBefore=document.activeElement;closing=false;
  dialog=document.createElement("dialog");dialog.className="mv-tour mv-tour-no-target";dialog.setAttribute("data-no-i18n","");dialog.setAttribute("aria-labelledby","mv-tour-title");dialog.setAttribute("aria-describedby","mv-tour-description");
  spot=text("div","","mv-tour-spot");spot.hidden=true;spot.setAttribute("aria-hidden","true");
  card=text("section","","mv-tour-card");dialog.append(spot,card);
  (document.fullscreenElement||document.body).append(dialog);
  dialog.addEventListener("cancel",e=>{e.preventDefault();closeTour("in_progress");});
  dialog.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();e.preventDefault();closeTour("in_progress");}});
  root.classList.add("mv-tour-active");dialog.showModal();
  window.addEventListener("resize",resize);window.addEventListener("scroll",schedulePosition,true);
  draw();
 }
 return {load,open,render:draw,close:()=>closeTour("in_progress"),get progress(){return progress;},retry(){const cached=storageGet(key);if(cached)void persist(progress.status,progress.step);}};
}
async function authenticatedRole(role){
 const {data:{session},error}=await supabase.auth.getSession();if(error||!session?.user)return null;
 if(role.startsWith("room-"))return session.user.id; // role from the authorized lesson token, not URL
 const {data,error:memberError}=await supabase.from("studio_members").select("id").eq("user_id",session.user.id).eq("status","active").in("role",role==="teacher"?["owner","teacher"]:["student"]).limit(1);
 return !memberError&&data?.length?session.user.id:null;
}
async function initialize(role,automatic){
 if(ready||!guides[role])return;ready=true;
 try{
  const id=await authenticatedRole(role);if(!id)return;
  controller=userGuide(id,role);const loaded=await controller.load();
  if(roomButton){roomButton.hidden=false;roomButton.textContent=copy().guide;roomButton.onclick=()=>controller.open(terminal(controller.progress.status));}
  const url=new URL(location.href),restart=url.searchParams.get("tour")==="1";
  if(automatic&&restart){url.searchParams.delete("tour");history.replaceState(history.state,"",url);controller.open(true);}
  else if(automatic&&loaded&&!terminal(controller.progress.status))controller.open();
 }catch(error){console.warn("Guide unavailable",error?.message);}
}
if(replayLink){replayLink.textContent=copy().replay;}
if(pageRole==="teacher"||pageRole==="student"){
 if(pageRole==="student"&&document.body.dataset.studentAuthReady!=="true"){document.addEventListener("student:context-ready",()=>void initialize(pageRole,true),{once:true});}
 else void initialize(pageRole,true);
}
if(roomButton){
 document.addEventListener("melody:room-guide-ready",e=>void initialize("room-"+e.detail.role,false));
 const role=roomButton.dataset.role;if(role)void initialize("room-"+role,false);
 document.addEventListener("melody:room-guide-close",()=>{controller?.close();roomButton.hidden=true;});
}
new MutationObserver(()=>{if(replayLink)replayLink.textContent=copy().replay;if(roomButton)roomButton.textContent=copy().guide;controller?.render();}).observe(root,{attributes:true,attributeFilter:["lang"]});
window.addEventListener("online",()=>{controller?.retry();});
