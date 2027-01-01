import { supabase } from "./core/supabase-client.js";
import { getStudentContext } from "./student-auth-context.js?v=20261217-archive1";
import { readPages } from "./core/query-pages.js";
import { createQueuedRefresh, bindRefreshLifecycle } from "./core/refresh-lifecycle.js";

const $=id=>document.getElementById(id);
const copy={
 en:{title:"Classroom",minute:"min",calendar:"View calendar",loading:"Loading lessons …",empty:"No upcoming online lessons",emptyCopy:"When your teacher schedules an online lesson, it will appear here.",error:"Could not load lessons",errorCopy:"Check your connection and try again.",retry:"Try again",current:"Scheduled now",next:"Next online lesson",voice:"Voice",piano:"Piano",lesson:"Lesson",join:"Join the classroom",prepare:"Open the classroom",hint:"Check your camera and microphone before joining.",checking:"Checking the lesson …",changed:"The lesson has been updated. Check the time before continuing."},
 no:{title:"Undervisningsrom",minute:"min",calendar:"Se kalenderen",loading:"Henter undervisningstimer …",empty:"Ingen kommende nettundervisning",emptyCopy:"Når læreren planlegger en ny online-time, vises den her.",error:"Kunne ikke hente undervisningstimene",errorCopy:"Kontroller tilkoblingen og prøv igjen.",retry:"Prøv igjen",current:"Planlagt nå",next:"Neste nettundervisning",voice:"Vokal",piano:"Piano",lesson:"Undervisningstime",join:"Gå til undervisningsrommet",prepare:"Åpne undervisningsrommet",hint:"Kontroller kamera og mikrofon før du blir med.",checking:"Kontrollerer timen …",changed:"Undervisningstimen er oppdatert. Kontroller tidspunktet før du fortsetter."},
 uk:{title:"Навчальна кімната",minute:"хв",calendar:"Переглянути календар",loading:"Завантаження уроків …",empty:"Немає майбутніх онлайн-уроків",emptyCopy:"Коли викладач запланує новий онлайн-урок, він з’явиться тут.",error:"Не вдалося завантажити уроки",errorCopy:"Перевірте з’єднання й повторіть спробу.",retry:"Повторити",current:"Заплановано на зараз",next:"Наступний онлайн-урок",voice:"Вокал",piano:"Піаніно",lesson:"Урок",join:"Перейти до навчальної кімнати",prepare:"Відкрити навчальну кімнату",hint:"Перевірте камеру й мікрофон перед приєднанням.",checking:"Перевірка уроку …",changed:"Урок оновлено. Перевірте час перед продовженням."},
 ru:{title:"Учебная комната",minute:"мин",calendar:"Посмотреть календарь",loading:"Загрузка уроков …",empty:"Нет предстоящих онлайн-уроков",emptyCopy:"Когда преподаватель запланирует новый онлайн-урок, он появится здесь.",error:"Не удалось загрузить уроки",errorCopy:"Проверьте соединение и повторите попытку.",retry:"Повторить",current:"Запланировано на сейчас",next:"Следующий онлайн-урок",voice:"Вокал",piano:"Пианино",lesson:"Урок",join:"Перейти в учебную комнату",prepare:"Открыть учебную комнату",hint:"Проверьте камеру и микрофон перед подключением.",checking:"Проверка урока …",changed:"Урок обновлён. Проверьте время перед продолжением."}
};
const lang=()=>document.documentElement.lang.split("-")[0];
const t=()=>copy[lang()]||copy.no;
const locale=()=>({no:"nb-NO",uk:"uk-UA",ru:"ru-RU",en:"en-GB"})[lang()]||"nb-NO";
const requestedLessonId=new URLSearchParams(location.search).get("lesson_id");
const requestedAudioMode=new URLSearchParams(location.search).get("audio_mode");
const specificCopy={
 en:['Lesson unavailable','This lesson may have been cancelled, completed, or may not belong to your account.'],
 no:["Undervisningstimen er ikke tilgjengelig","Timen kan være avlyst, avsluttet eller ikke knyttet til kontoen din."],
 uk:["Цей урок недоступний","Урок міг бути скасований, завершений або не належати вашому акаунту."],
 ru:["Этот урок недоступен","Урок мог быть отменён, завершён или не принадлежать вашему аккаунту."]
};
let context=null,lessons=[],loaded=false,failed=false,checking=false,changed=false,renderedKey="";
function pickLesson(now=Date.now()){
  if(!context)return null;
  const rows=lessons.filter(l=>l.id&&l.student_profile_id===context.studentId&&l.studio_id===context.studioId&&l.status==="scheduled"&&l.delivery_mode==="online")
    .map(l=>({...l,start:Date.parse(l.starts_at),end:Date.parse(l.starts_at)+Number(l.duration_minutes)*60000}))
    .filter(l=>Number.isFinite(l.start)&&Number.isFinite(l.end)&&l.end>l.start&&l.end>now)
    .sort((a,b)=>a.start-b.start||String(a.id).localeCompare(String(b.id)));
  if(requestedLessonId!==null)return rows.find(l=>l.id===requestedLessonId)||null;
  const current=rows.filter(l=>l.start<=now).at(-1);
  return current||rows.find(l=>l.start>now)||null;
}
function dateFormat(value,options){
  try{return new Intl.DateTimeFormat(locale(),{...options,timeZone:context?.timezone||"Europe/Oslo"}).format(value);}
  catch{return new Intl.DateTimeFormat(locale(),{...options,timeZone:"Europe/Oslo"}).format(value);}
}
function render(){
  const c=t(),now=Date.now(),lesson=!failed?pickLesson(now):null,card=$("studentRoomCard"),empty=$("roomEmpty");
  $("roomPageTitle").textContent=c.title;$("roomCalendarLink").textContent=c.calendar;
  document.title=c.title+" | Melody Voice Classroom";
  $("roomRetry").textContent=c.retry;
  $("roomNotice").hidden=!changed;$("roomNotice").textContent=changed?c.changed:"";
  card.hidden=!lesson;empty.hidden=Boolean(lesson);card.setAttribute("aria-busy",String(!loaded||checking));
  $("roomJoinButton").disabled=checking||!lesson;
  if(!lesson){
    $("roomEmptyTitle").textContent=failed?c.error:loaded?(requestedLessonId!==null?(specificCopy[lang()]||specificCopy.no)[0]:c.empty):c.loading;
    $("roomEmptyCopy").textContent=failed?c.errorCopy:loaded?(requestedLessonId!==null?(specificCopy[lang()]||specificCopy.no)[1]:c.emptyCopy):"";
    $("roomRetry").hidden=!failed;
    renderedKey="";
    return;
  }
  const current=lesson.start<=now;
  const key=[lesson.id,lesson.starts_at,lesson.duration_minutes,lesson.subject,lesson.topic,current,lang()].join("|");
  if(renderedKey!==key){
    $("roomLessonState").textContent=current?c.current:c.next;
    $("roomLessonState").dataset.current=String(current);
    $("roomLessonTitle").textContent=c[lesson.subject]||c.lesson;
    const topic=String(lesson.topic||"").trim();
    $("roomLessonTopic").hidden=!topic;$("roomLessonTopic").textContent=topic;
    const date=$("roomLessonDate");date.dateTime=lesson.starts_at;
    date.textContent=dateFormat(lesson.start,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    $("roomLessonTime").textContent=dateFormat(lesson.start,{hour:"2-digit",minute:"2-digit"})+" – "+dateFormat(lesson.end,{hour:"2-digit",minute:"2-digit"});
    $("roomLessonDuration").textContent=Number(lesson.duration_minutes)+" "+c.minute;
    card.dataset.lessonId=lesson.id;renderedKey=key;
  }
  $("roomJoinLabel").textContent=checking?c.checking:current?c.join:c.prepare;
  $("roomJoinHint").textContent=c.hint;
}
const refresh=createQueuedRefresh(async()=>{
  if(!context)return;
  try{
    lessons=await readPages(()=>supabase.from("lessons")
      .select("id,studio_id,student_profile_id,subject,starts_at,duration_minutes,delivery_mode,topic,status")
      .eq("studio_id",context.studioId).eq("student_profile_id",context.studentId)
      .eq("status","scheduled").eq("delivery_mode","online")
      .order("starts_at",{ascending:true}).order("id"));
    loaded=true;failed=false;
  }catch(error){failed=true;console.warn("Could not load student online lessons",error?.message);}
  render();
});
$("roomRetry").addEventListener("click",()=>refresh());
$("roomJoinButton").addEventListener("click",async()=>{
  const before=pickLesson();
  if(!before||failed||checking)return;
  checking=true;changed=false;render();
  await refresh();
  const after=pickLesson();
  checking=false;
  if(failed){render();return;}
  if(!after||after.id!==before.id||after.starts_at!==before.starts_at||after.duration_minutes!==before.duration_minutes){
    changed=true;render();return;
  }
  const destination = new URLSearchParams({ lesson_id: after.id });
  if (requestedAudioMode === "separate") destination.set("audio_mode", "separate");
  window.location.assign("./lesson.html?" + destination.toString());
  render();
});
window.addEventListener("classroom-language-change",()=>{renderedKey="";render();});
render();
getStudentContext().then(async value=>{
  if(!value)return;context=value;
  const channel=supabase.channel("student-room-entry:"+context.studentId)
    .on("postgres_changes",{event:"*",schema:"public",table:"lessons",filter:"student_profile_id=eq."+context.studentId},refresh)
    .subscribe(status=>{if(status==="SUBSCRIBED")refresh();});
  bindRefreshLifecycle(supabase,channel,refresh);
  const clock=setInterval(()=>{if(document.visibilityState==="visible")render();},10000);
  const fallback=setInterval(()=>{if(document.visibilityState==="visible")refresh();},60000);
  window.addEventListener("pagehide",event=>{if(!event.persisted){clearInterval(clock);clearInterval(fallback);}});
  await refresh();
}).catch(error=>{failed=true;render();console.warn("Student room entry failed",error?.message);});
