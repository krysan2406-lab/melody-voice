// Local elapsed time in the live room, independent from planned duration/billing.
export function formatLessonElapsed(seconds) {
  const total=Math.max(0,Math.floor(Number(seconds)||0));
  const hours=Math.floor(total/3600);
  const minutes=Math.floor(total/60)%60;
  const rest=total%60;
  const pad=n=>String(n).padStart(2,"0");
  return hours>0?`${pad(hours)}:${pad(minutes)}:${pad(rest)}`:`${pad(minutes)}:${pad(rest)}`;
}

export function createLessonSessionClock({now=Date.now, schedule=setInterval, cancel=clearInterval, onTick=()=>{}}={}) {
  let startedAt=null, stoppedAt=null, lastElapsed=0, ticker=null;
  function elapsed() {
    if(startedAt===null)return 0;
    const measured=Math.max(0,Math.floor(((stoppedAt??now())-startedAt)/1000));
    lastElapsed=Math.max(lastElapsed,measured);
    return lastElapsed;
  }
  function tick(){onTick(formatLessonElapsed(elapsed()));}
  return {
    start(){
      if(startedAt!==null)return false;
      startedAt=now();
      tick();
      ticker=schedule(tick,250);
      return true;
    },
    stop(){
      if(startedAt===null)return null;
      if(stoppedAt===null){
        stoppedAt=now();
        if(ticker!==null){cancel(ticker);ticker=null;}
        tick();
      }
      return elapsed();
    },
    get hasStarted(){return startedAt!==null;},
    get running(){return startedAt!==null&&stoppedAt===null;},
    elapsed,
    refresh:tick
  };
}
