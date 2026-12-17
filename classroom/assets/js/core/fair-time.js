// The browser never supplies a teaching duration for an online lesson.
import { formatLessonElapsed } from "./lesson-session-clock.js?v=20261217-lesson-finish1";
export const formatFairTime=ms=>formatLessonElapsed(Math.floor(Math.max(0,Number(ms)||0)/1000));
export const fairTimeMinutes=ms=>{
  const total=Math.max(0,Math.floor((Number(ms)||0)/1000));
  return total%60 ? `${Math.floor(total/60)}:${String(total%60).padStart(2,"0")}` : String(total/60);
};
export function fairTimeBalances(records){
  const result=new Map();
  for(const r of records||[]){
    if(r.state!=="settled")continue;
    const key=r.student_profile_id+"|"+r.subject;
    result.set(key,(result.get(key)||0)+Number(r.credit_ms||0)-Number(r.compensated_ms||0));
  }
  return result;
}
export function createFairTimeSession({client,lessonId,onUpdate=()=>{},onStatus=()=>{},interval=10000,makeId=()=>crypto.randomUUID(),schedule=setInterval,cancel=clearInterval}){
  const connectionId=makeId();
  let timer=null, joined=false, stopped=false, inFlight=null, latest=null, generation=0, attempted=false;
  const rpc=async action=>{
    const {data,error}=await client.rpc("fair_time_heartbeat",{p_lesson_id:lessonId,p_connection_id:connectionId,p_action:action});
    if(error)throw error;
    latest=data;onUpdate(data);
    if(action!=="leave")onStatus(data.both_active?"active":"waiting");
    return data;
  };
  async function tick(){
    if(stopped||inFlight)return;
    const epoch=generation;
    attempted=true;
    inFlight=(async()=>{
      try{await rpc(joined?"beat":"join");if(epoch===generation)joined=true;}
      catch(error){joined=false;onStatus("paused");console.warn("Fair Time connection unavailable",error?.code||error?.message);}
    })();
    try{await inFlight;}finally{inFlight=null;}
  }
  return {
    start(){if(stopped||timer!==null)return;void tick();timer=schedule(()=>void tick(),interval);},
    async stop(){if(stopped)return latest;stopped=true;if(timer!==null){cancel(timer);timer=null;}
      try{if(inFlight)await inFlight;if(attempted)await rpc("leave");}
      catch(error){onStatus("paused");console.warn("Fair Time leave was not confirmed",error?.code||error?.message);}
      return latest;
    },
    pause(){generation++;if(timer!==null){cancel(timer);timer=null;}joined=false;onStatus("paused");},
    get latest(){return latest;}
  };
}
