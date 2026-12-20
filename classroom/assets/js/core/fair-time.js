// The browser never supplies a teaching duration for an online lesson.
import { formatLessonElapsed } from "./lesson-session-clock.js?v=20261217-lesson-finish1";
export const formatFairTime=ms=>formatLessonElapsed(Math.floor(Math.max(0,Number(ms)||0)/1000));
// Renders a shared server snapshot smoothly without changing persisted lesson time.
export function createFairTimeDisplayClock({now=Date.now,schedule=setInterval,cancel=clearInterval,onUpdate=()=>{},maxProjectionMs=10000}={}){
  let actualMs=0,plannedMs=0,serverAt=0,serverOffsetMs=0,bothActive=false,ticker=null;
  const value=()=>{
    const projected=bothActive&&serverAt>0?Math.min(maxProjectionMs,Math.max(0,now()+serverOffsetMs-serverAt)):0;
    return actualMs+Math.floor(projected/1000)*1000;
  };
  const render=()=>onUpdate({actual_ms:value(),planned_ms:plannedMs});
  return {
    update(result){
      actualMs=Math.max(0,Number(result?.actual_ms)||0);
      plannedMs=Math.max(0,Number(result?.planned_ms)||0);
      serverAt=Date.parse(result?.server_now)||0;
      serverOffsetMs=Number.isFinite(Number(result?._serverOffsetMs))?Number(result._serverOffsetMs):0;
      bothActive=!!result?.both_active&&serverAt>0;
      render();
    },
    start(){if(ticker===null){render();ticker=schedule(render,1000);}},
    pause(){actualMs=value();bothActive=false;render();},
    stop(){if(ticker!==null){cancel(ticker);ticker=null;}this.pause();},
    refresh:render,
    get actualMs(){return value();}
  };
}

export const fairTimeMinutes=ms=>{
  const total=Math.max(0,Math.floor((Number(ms)||0)/1000));
  return total%60 ? `${Math.floor(total/60)}:${String(total%60).padStart(2,"0")}` : String(total/60);
};
// Count only sessions whose real duration has been confirmed by both participants.
 // Online sessions are final when both participants have left; in-person sessions
 // become measurable only after matching confirmations; settled legacy rows count too.
export function fairTimeCompletedCounts(records, studentIds){
  const allowed=studentIds?new Set(studentIds):null;
  const counts=new Map();
  for(const record of records||[]){
    const actual=Math.max(0,Number(record.actual_ms)||0);
    const confirmed=Boolean(record.finalized_at)||record.state==="settled"||record.source==="in_person";
    if(actual<=0||!confirmed||(allowed&&!allowed.has(record.student_profile_id)))continue;
    counts.set(record.student_profile_id,(counts.get(record.student_profile_id)||0)+1);
  }
  return counts;
}
export function fairTimeOutstandingMs(record){
  // Package-backed lesson time is accounted for only in the package balance,
  // never in the separate Fair Time credit bank, even after settlement.
  if(record?.package_id)return 0;
  // Settled non-package lessons can carry make-up debt in credit_ms.
  if(record?.state==="settled"){
    return Math.max(0,Number(record.credit_ms||0)-Number(record.compensated_ms||0));
  }
  // A finalized tracking row already has an authoritative two-party duration.
  // Show its shortfall immediately, before the teacher later settles the lesson.
  if(record?.state==="tracking"&&record.finalized_at){
    return Math.max(0,Number(record.planned_ms||0)-Number(record.actual_ms||0));
  }
  return 0;
}
export function fairTimeBalances(records){
  const result=new Map();
  for(const r of records||[]){
    // Package sessions now carry unused time in their package balance, not a second Fair Time credit.
    if(r.package_id)continue;
    // Settled compensation rows may be negative and must offset prior credit.
    const delta=r.state==="settled"
      ? Number(r.credit_ms||0)-Number(r.compensated_ms||0)
      : r.state==="tracking"&&r.finalized_at
        ? Math.max(0,Number(r.planned_ms||0)-Number(r.actual_ms||0))
        : 0;
    if(!delta)continue;
    const key=r.student_profile_id+"|"+r.subject;
    result.set(key,(result.get(key)||0)+delta);
  }
  return result;
}

const errorToken=error=>{
  const message=[error?.message,error?.details,error?.hint,error?.code].filter(Boolean).join(" ");
  return message.match(/FAIR_TIME_[A-Z_]+/)?.[0]||"";
};

export function createFairTimeSession({
  client,
  lessonId,
  onUpdate=()=>{},
  onStatus=()=>{},
  interval=10000,
  makeId=()=>crypto.randomUUID(),
  schedule=setInterval,
  cancel=clearInterval,
  scheduleTimeout=setTimeout,
  cancelTimeout=clearTimeout,
  now=Date.now,
  lessonStartsAt=null
}){
  const connectionId=makeId();
  let timer=null,retryTimer=null,joined=false,hasPresence=false,stopped=false,blocked=false,inFlight=null,latest=null,generation=0;
  const clearHeartbeat=()=>{
    if(timer!==null){cancel(timer);timer=null;}
  };
  const clearRetry=()=>{
    if(retryTimer!==null){cancelTimeout(retryTimer);retryTimer=null;}
  };
  const rpc=async action=>{
    const requestStartedAt=now();
    const {data,error}=await client.rpc("fair_time_heartbeat",{p_lesson_id:lessonId,p_connection_id:connectionId,p_action:action});
    if(error)throw error;
    const receivedAt=now();
    const serverAt=Date.parse(data?.server_now);
    const serverOffsetMs=Number.isFinite(serverAt)?serverAt-((requestStartedAt+receivedAt)/2):0;
    latest={...data,_serverOffsetMs:serverOffsetMs};
    if(action==="leave")hasPresence=false;
    else hasPresence=true;
    onUpdate(latest);
    if(action!=="leave")onStatus(data.both_active?"active":"waiting");
    return latest;
  };
  async function resolveLessonStart(){
    if(lessonStartsAt)return lessonStartsAt;
    if(typeof client?.from!=="function")return null;
    const {data,error}=await client.from("lessons").select("starts_at").eq("id",lessonId).maybeSingle();
    if(error)throw error;
    return data?.starts_at||null;
  }
  async function deferOutsideWindow(epoch){
    joined=false;
    hasPresence=false;
    clearHeartbeat();
    onStatus("waiting");
    let startsAt;
    try{startsAt=await resolveLessonStart();}
    catch(error){
      blocked=true;
      onStatus("paused");
      console.warn("Fair Time could not resolve the lesson start after an outside-window response",error?.message||error);
      return;
    }
    if(stopped||epoch!==generation)return;
    if(!startsAt){blocked=true;onStatus("paused");return;}
    const start=Date.parse(startsAt);
    if(!Number.isFinite(start))return;
    const opensAt=start-15*60*1000;
    const closesAt=start+4*60*60*1000;
    const current=now();
    // The server accepts heartbeats only from 15 minutes before the lesson
    // until 4 hours after its scheduled start. Wait once for that boundary.
    if(current<opensAt){
      onStatus("scheduled");
      retryTimer=scheduleTimeout(()=>{
        retryTimer=null;
        if(stopped||epoch!==generation)return;
        void tick();
        if(!stopped&&timer===null)timer=schedule(()=>void tick(),interval);
      },opensAt-current+1500);
      return;
    }
    // A response outside the server window while the local clock says the
    // lesson is already in-window (or the window has ended) is not transient.
    blocked=true;
    onStatus("paused");
  }
  async function tick(){
    if(stopped||inFlight||retryTimer!==null)return;
    const epoch=generation;
    inFlight=(async()=>{
      try{
        await rpc(joined?"beat":"join");
        if(epoch===generation)joined=true;
      }catch(error){
        joined=false;
        const code=errorToken(error);
        if(code==="FAIR_TIME_OUTSIDE_WINDOW"){
          await deferOutsideWindow(epoch);
        }else if(["FAIR_TIME_NOT_ACTIVE","FAIR_TIME_ACCESS_DENIED","FAIR_TIME_BAD_ACTION"].includes(code)){
          blocked=true;
          clearHeartbeat();
          onStatus("paused");
        }else{
          onStatus("paused");
          console.warn("Fair Time connection unavailable",code||error?.message||error);
        }
      }
    })();
    try{await inFlight;}finally{inFlight=null;}
  }
  return {
    start(){
      if(stopped||blocked||timer!==null||retryTimer!==null)return;
      void tick();
      if(timer===null)timer=schedule(()=>void tick(),interval);
    },
    async stop(){
      if(stopped)return latest;
      stopped=true;
      clearHeartbeat();
      clearRetry();
      if(inFlight)await inFlight;
      if(hasPresence){
        try{await rpc("leave");}
        catch(error){
          onStatus("paused");
          console.warn("Fair Time leave was not confirmed",errorToken(error)||error?.message||error);
        }
      }
      return latest;
    },
    pause(){
      generation++;
      clearHeartbeat();
      clearRetry();
      joined=false;
      onStatus("paused");
    },
    get latest(){return latest;}
  };
}


export function createFairTimeFinalizer({
  client,
  lessonId,
  onUpdate=()=>{},
  interval=5000,
  maxWait=300000,
  scheduleTimeout=setTimeout,
  cancelTimeout=clearTimeout,
  now=Date.now
}){
  let timer=null,startedAt=0,stopped=false,inFlight=false;
  const stop=()=>{stopped=true;if(timer!==null){cancelTimeout(timer);timer=null;}};
  const poll=async()=>{
    if(stopped||inFlight)return;
    inFlight=true;
    try{
      const {data,error}=await client.rpc("fair_time_snapshot",{p_lesson_id:lessonId});
      if(error)throw error;
      if(data)onUpdate(data);
      if(data?.finalized){stop();return;}
    }catch(error){
      onUpdate({error});
    }finally{
      inFlight=false;
    }
    if(stopped)return;
    if(now()-startedAt>=maxWait){
      onUpdate({timed_out:true});
      stop();
      return;
    }
    timer=scheduleTimeout(()=>{timer=null;void poll();},interval);
  };
  return {
    start(){if(stopped||startedAt)return;startedAt=now();void poll();},
    stop,
    get running(){return !stopped&&startedAt>0;}
  };
}
