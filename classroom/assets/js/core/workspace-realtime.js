import { safeExternalUrl } from "./security.js";
import { WORKSPACE_LAYOUT_IDS } from "./workspace-layout.js";
// Validate untrusted collaboration payloads before touching the workspace.
const uuid = v => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const record = v => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (v,min,max) => typeof v === "number" && Number.isFinite(v) && v>=min && v<=max;
const midi = v => Number.isInteger(v) && v>=21 && v<=108;
const page = v => Number.isInteger(v) && v>=1 && v<=100000;
const role = v => v==="teacher" || v==="student";
const modes = new Set(["video","piano","pdf","link"]);
const stamp = v => finite(v,0,Date.now()+300000);
const epoch = v => finite(v,1_000_000_000_000,4_102_444_800_000);
const clockRequestId = v => typeof v === "string" && /^[A-Za-z0-9:_-]{1,128}$/.test(v);
const youtubeVideoId = v => typeof v === "string" && /^[A-Za-z0-9_-]{11}$/.test(v);
const resource = v => safeExternalUrl(v) !== null;
export function validWorkspaceStroke(s,p,lessonId) {
  return record(s) && uuid(s.id) && s.user_id===p.userId &&
    s.lesson_id===lessonId && s.material_id===p.materialId && s.page_number===p.pageNumber &&
    ["pen","highlighter"].includes(s.tool) && typeof s.color==="string" && /^#[0-9a-f]{6}$/i.test(s.color) &&
    finite(s.size,0.001,0.03) && Array.isArray(s.points) && s.points.length>=1 && s.points.length<=1800 &&
    s.points.every(point=>record(point)&&finite(point.x,0,1)&&finite(point.y,0,1));
}
export function validWorkspacePresence(p,localId,remoteId,remoteRole) {
  return record(p)&&uuid(p.userId)&&p.userId!==localId&&p.userId===remoteId&&p.role===remoteRole&&
    (p.audioMode===undefined||["mixed","separate"].includes(p.audioMode))&&
    WORKSPACE_LAYOUT_IDS.has(p.layout)&&stamp(p.layoutUpdatedAt)&&
    (p.mode===null||modes.has(p.mode))&&stamp(p.modeUpdatedAt);
}
export function validateWorkspacePayload(event,p,{localId,remoteId,remoteRole,lessonId}={}) {
  if(!record(p)||!uuid(p.userId)||p.userId===localId||p.userId!==remoteId) return false;
  if(p.role!==undefined && (!role(p.role)||p.role!==remoteRole)) return false;
  switch(event){
    case "piano-note-on": return midi(p.midi)&&(p.velocity===undefined||(Number.isInteger(p.velocity)&&p.velocity>=1&&p.velocity<=127))&&(p.input===undefined||p.input==="midi");
    case "piano-note-off": return midi(p.midi);
    case "piano-state": return Array.isArray(p.notes)&&p.notes.length<=88&&p.notes.every(midi);
    case "piano-latency-ping": case "piano-latency-pong": return uuid(p.pingId);
    case "piano-state-request": case "materials-refresh": case "youtube-state-request": case "workspace-state-request": return true;
    case "youtube-clock-sync-request":
      return remoteRole==="student"&&p.role==="student"&&youtubeVideoId(p.videoId)&&clockRequestId(p.requestId)&&epoch(p.clientSentAt);
    case "youtube-clock-sync-response":
      return remoteRole==="teacher"&&p.role==="teacher"&&youtubeVideoId(p.videoId)&&clockRequestId(p.requestId)&&
        epoch(p.clientSentAt)&&epoch(p.ownerReceivedAt)&&epoch(p.ownerSentAt)&&p.ownerSentAt>=p.ownerReceivedAt;
    case "pdf-state-request": return role(p.role)&&p.role===remoteRole;
    case "pdf-state": return role(p.role)&&p.role===remoteRole&&uuid(p.materialId)&&page(p.pageNumber);
    case "workspace-layout": return role(p.role)&&WORKSPACE_LAYOUT_IDS.has(p.layout)&&stamp(p.layoutUpdatedAt);
    case "workspace-mode": return role(p.role)&&modes.has(p.mode)&&stamp(p.modeUpdatedAt);
    case "material-file-open": return role(p.role)&&uuid(p.materialId);
    case "material-media-state": return remoteRole==="teacher"&&p.role==="teacher"&&uuid(p.materialId)&&finite(p.currentTime,0,86400)&&typeof p.paused==="boolean";
    case "material-media-ready": return remoteRole==="student"&&p.role==="student"&&uuid(p.materialId);
    case "pdf-open": case "pdf-page": return uuid(p.materialId)&&page(p.pageNumber);
    case "pdf-stroke": case "pdf-stroke-preview": return uuid(p.materialId)&&page(p.pageNumber)&&validWorkspaceStroke(p.stroke,p,lessonId);
    case "pdf-clear-page": return remoteRole==="teacher"&&uuid(p.materialId)&&page(p.pageNumber);
    case "youtube-playback": return role(p.role)&&youtubeVideoId(p.videoId)&&[0,1,2].includes(p.playerState)&&finite(p.currentTime,0,86400)&&epoch(p.sentAt);
    case "resource-link": return resource(p.url)&&(p.materialId==null||uuid(p.materialId));
    default: return false;
  }
}
// Per-event sliding windows; a separate aggregate limit prevents event mixing.
// Release events have their own budget so rapid playing does not trap notes.
export function createWorkspaceRateLimiter(now=()=>performance.now()) {
  const windows=new Map();
  const limits={"piano-note-on":120,"piano-note-off":120,"piano-latency-ping":2,"piano-latency-pong":2,"pdf-stroke-preview":35,"pdf-stroke":30,"piano-state":8,"piano-state-request":4,"workspace-state-request":4,"youtube-state-request":4,"youtube-clock-sync-request":8,"youtube-clock-sync-response":8,"materials-refresh":6,"pdf-open":5,"pdf-state":5,"pdf-state-request":4,"material-file-open":5,"resource-link":5,"pdf-page":15,"workspace-layout":12,"workspace-mode":12};
  function accept(key,limit,t){
    const list=windows.get(key)||[];
    while(list.length&&list[0]<=t-1000)list.shift();
    if(list.length>=limit)return false;
    list.push(t);windows.set(key,list);return true;
  }
  return {allow(event){const t=now();return accept(event,limits[event]||20,t)&& (event==="piano-note-off"||accept("*",240,t));},reset(){windows.clear();}};
}
export function createWorkspaceListeners() {
  const controller=new AbortController();
  return {signal:controller.signal,on(target,event,handler,options={}){target?.addEventListener(event,handler,{...options,signal:controller.signal});},destroy(){controller.abort();}};
}
