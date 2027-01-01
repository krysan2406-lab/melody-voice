// Shared layout state travels by Broadcast, not by repeated Presence.track().
import { WORKSPACE_LAYOUT_IDS } from "./workspace-layout.js?v=20270101-materials-room1";

export function createWorkspaceLayoutSync({state, send, onRemote, now=Date.now, schedule=setTimeout, cancel=clearTimeout, delay=150}) {
  let timer=null, pending=false, inFlight=false, stopped=false, retries=0;
  const ready=()=>!stopped && state.connected && !state.destroyed;
  const payload=()=>({layout:state.currentLayout,layoutUpdatedAt:state.layoutUpdatedAt,userId:state.userId,role:state.role});
  function arm(wait=delay) {
    if(!ready()||inFlight||timer!==null||!pending)return;
    timer=schedule(()=>{timer=null;void flush();},wait);
  }
  async function flush(){
    if(!ready()||inFlight||!pending)return;
    pending=false;
    if(!state.layoutUpdatedAt)return;
    inFlight=true;
    const sent=payload();
    let ok=false;
    try { ok=await send("workspace-layout",sent)===true; } catch { /* Retry below. */ }
    finally { inFlight=false; }
    if(stopped)return;
    if(ok){retries=0;arm();return;}
    if(pending){retries=0;arm();return;}
    if(retries<3){pending=true;retries++;arm(500*2**(retries-1));}
  }
  function publishCurrent(){
    if(stopped||!state.layoutUpdatedAt)return;
    pending=true;
    retries=0;
    arm();
  }
  function select(layout){
    if(stopped||!WORKSPACE_LAYOUT_IDS.has(layout))return false;
    state.currentLayout=layout;
    state.layoutUpdatedAt=Math.max(now(),state.layoutUpdatedAt+1);
    state.currentMode=null;
    state.modeUpdatedAt=0;
    publishCurrent();
    return true;
  }
  function receive(layout, timestamp){
    if(stopped||!WORKSPACE_LAYOUT_IDS.has(layout)||!Number.isFinite(timestamp)||timestamp<=0)return false;
    // Deterministic tie break gives both peers the same result even on same-ms clicks.
    if(timestamp<state.layoutUpdatedAt||(timestamp===state.layoutUpdatedAt&&layout<=state.currentLayout))return false;
    const changed=layout!==state.currentLayout;
    state.currentLayout=layout;
    state.layoutUpdatedAt=timestamp;
    state.currentMode=null;
    state.modeUpdatedAt=0;
    if(changed)onRemote(layout,timestamp);
    return true;
  }
  function pause(){
    if(timer!==null){cancel(timer);timer=null;}
  }
  function resume(){
    if(!ready())return;
    publishCurrent();
    // A joining/reconnecting peer requests the live state, not a stale presence snapshot.
    void Promise.resolve().then(()=>send("workspace-state-request",{userId:state.userId,role:state.role})).catch(()=>{});
  }
  return {select,receive,publishCurrent,pause,resume,destroy(){stopped=true;pause();pending=false;}};
}
