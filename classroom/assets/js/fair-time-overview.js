import {supabase} from "./core/supabase-client.js";
import {readPages} from "./core/query-pages.js";
import {fairTimeBalances,fairTimeMinutes,fairTimeOutstandingMs} from "./core/fair-time.js?v=20261219-package-time2";
const root=document.querySelector("[data-fair-overview]");
const teacher=root?.dataset.fairOverview==="teacher";
const words={
 en:["Lesson time","Time owed","History","No recorded time yet.","Scheduled","Confirmed","Time owed","Made up","Extra","Confirm in-person lesson","Minutes","Confirm","Waiting for matching confirmation.","Time confirmed by both participants.","Could not load lesson time. Please try again.","Not confirmed","Voice","Piano","Refresh","Recording in progress"],
 no:["Undervisningstid","Tid til gode","Historikk","Ingen registrert tid ennå.","Avtalt","Bekreftet","Til gode","Kompensert","Ekstra","Bekreft fysisk time","Minutter","Bekreft","Venter på samsvarende bekreftelse.","Tiden er bekreftet av begge.","Kunne ikke hente undervisningstid. Prøv igjen.","Ikke bekreftet","Vokal","Piano","Oppdater","Under registrering"],
 uk:["Навчальний час","Залишок до компенсації","Історія","Поки немає облікованого часу.","Заплановано","Підтверджено","До компенсації","Компенсовано","Додатково","Підтвердити очний урок","Хвилини","Підтвердити","Очікується однакове підтвердження.","Час підтверджено обома.","Не вдалося отримати навчальний час. Спробуйте ще.","Не підтверджено","Вокал","Фортепіано","Оновити","Облік триває"],
 ru:["Учебное время","Остаток к компенсации","История","Пока нет учтённого времени.","Запланировано","Подтверждено","К компенсации","Компенсировано","Дополнительно","Подтвердить очное занятие","Минуты","Подтвердить","Ожидается совпадающее подтверждение.","Время подтверждено обоими.","Не удалось загрузить учебное время. Попробуйте ещё.","Не подтверждено","Вокал","Фортепиано","Обновить","На регистрации"]
};
const t=i=>(words[document.documentElement.lang]||words.no)[i];
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;n.setAttribute("data-no-i18n","");return n;};
const fmt=ms=>fairTimeMinutes(ms)+" "+(document.documentElement.lang==="no"||document.documentElement.lang==="en"?"min":"хв".replace("хв",document.documentElement.lang==="ru"?"мин":"хв"));
const date=s=>new Intl.DateTimeFormat(document.documentElement.lang==="en"?"en-GB":document.documentElement.lang==="uk"?"uk-UA":document.documentElement.lang==="ru"?"ru-RU":"nb-NO",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Oslo"}).format(new Date(s));
let busy=false, refreshQueued=false, context=null, snapshot=null, channel=null;
function render(){
 if(!snapshot||!root)return;
 const {records,profiles,lessons,physical}=snapshot;
 const expanded=root.querySelector("details")?.open||false;
 const name=id=>profiles.get(id)||"";
 const subject=s=>s==="piano"?t(17):t(16);
 const h=el("div",null,"fair-heading");h.append(el("h2",t(0)));const refresh=el("button",t(18),"fair-button");refresh.type="button";refresh.onclick=()=>load();h.append(refresh);
 const balances=fairTimeBalances(records);
 // Keep package make-up debt visible without mixing it into the separate
 // legacy Fair Time bank or the purchased package balance.
 const displayedBalances=new Map(balances);
 for(const r of records){
  if(!r.package_id)continue;
  const owed=fairTimeOutstandingMs(r);
  if(owed<=0)continue;
  const key=r.student_profile_id+"|"+r.subject;
  displayedBalances.set(key,(displayedBalances.get(key)||0)+owed);
 }
 const sum=[...displayedBalances.values()].reduce((a,b)=>a+Math.max(0,b),0);
 const hero=el("div",null,"fair-balance");hero.append(el("span",t(1)),el("strong",fmt(sum)));
 const list=el("div",null,"fair-balances");
 for(const [key,ms] of displayedBalances){if(ms<=0)continue;const [id,s]=key.split("|");const row=el("div",null,"fair-line");row.append(el("span",[teacher?name(id):"",subject(s)].filter(Boolean).join(" · ")),el("strong",fmt(ms)));list.append(row);}
 const history=el("details");history.open=expanded;history.append(el("summary",t(2)+" ("+records.length+")"));
 if(!records.length)history.append(el("p",t(3)));
 for(const r of [...records].sort((a,b)=>String(lessons.get(b.lesson_id)?.starts_at||b.created_at).localeCompare(String(lessons.get(a.lesson_id)?.starts_at||a.created_at)))){
  const row=el("div",null,"fair-entry");const stamp=lessons.get(r.lesson_id)?.starts_at||r.created_at;
  row.append(el("strong",[teacher?name(r.student_profile_id):"",subject(r.subject),stamp?date(stamp):""].filter(Boolean).join(" · ")));
  const cells=el("div",null,"fair-metrics");
  const pendingOwed=fairTimeOutstandingMs(r);
  for(const [label,value] of [[t(4),fmt(r.planned_ms)],[t(5),r.source==="unverified"?t(15):fmt(r.actual_ms)],[t(6),fmt(pendingOwed)],[t(7),fmt(r.compensated_ms)],[t(8),fmt(r.bonus_ms)]]){const c=el("span");c.append(el("small",label),el("b",value));cells.append(c);}
  row.append(cells);if(r.state==="tracking")row.append(el("small",t(19)));history.append(row);
 }
 const confirm=el("div",null,"fair-confirm");
 if(physical.length){confirm.append(el("h3",t(9)));
 for(const l of physical){const form=el("form",null,"fair-form");const label=el("label",[teacher?name(l.student_profile_id):"",subject(l.subject),date(l.starts_at)].filter(Boolean).join(" · "));
 const field=el("input");field.type="number";field.min="0";field.max="240";field.step="1";field.required=true;field.placeholder=t(10);field.setAttribute("aria-label",t(10));
 const button=el("button",t(11),"fair-button");button.type="submit";const msg=el("small");msg.setAttribute("role","status");form.append(label,field,button,msg);
 form.onsubmit=async e=>{e.preventDefault();button.disabled=true;try{const {data,error}=await supabase.rpc("fair_time_confirm_physical",{p_lesson_id:l.id,p_minutes:Number(field.value)});if(error)throw error;msg.textContent=t(data.matched?13:12);}catch(e){msg.textContent=t(14);}finally{button.disabled=false;}};
 confirm.append(form);}
 }
 root.replaceChildren(h,hero,list,history,confirm);
}
async function load(){
 if(!root)return;if(busy){refreshQueued=true;return;}busy=true;
 try{
 if(!context){const {data:{session}}=await supabase.auth.getSession();if(!session)return;
 const {data,error}=await supabase.from("studio_members").select("studio_id").eq("user_id",session.user.id).eq("status","active").in("role",teacher?["owner","teacher"]:["student"]);if(error)throw error;if(!data?.length)return;context={studio:data[0].studio_id,user:session.user.id};}
 const [records,profiles,lessons]=await Promise.all([
 readPages(()=>supabase.from("lesson_time_records").select("*").eq("studio_id",context.studio).order("lesson_id")),
 teacher?readPages(()=>supabase.from("student_profiles").select("id,preferred_name").eq("studio_id",context.studio).order("id")):[],
 readPages(()=>supabase.from("lessons").select("id,student_profile_id,subject,starts_at,duration_minutes,status,delivery_mode,teacher_user_id").eq("studio_id",context.studio).order("id"))
 ]);
 snapshot={records,profiles:new Map(profiles.map(x=>[x.id,x.preferred_name])),lessons:new Map(lessons.map(x=>[x.id,x])),physical:lessons.filter(x=>x.status==="scheduled"&&x.delivery_mode==="in_person"&&Date.parse(x.starts_at)<=Date.now()&&(!teacher||x.teacher_user_id===context.user))};
 if(!channel){
  channel=supabase.channel("fair-time-overview:"+context.studio+":"+(teacher?"teacher":"student"))
   .on("postgres_changes",{event:"*",schema:"public",table:"lesson_time_records",filter:"studio_id=eq."+context.studio},()=>void load())
   .subscribe();
  window.addEventListener("beforeunload",()=>{if(channel)void supabase.removeChannel(channel);},{once:true});
 }
 render();
 }catch(e){console.warn("Fair Time overview",e);root.replaceChildren(el("p",t(14)));const retry=el("button",t(18),"fair-button");retry.onclick=load;root.append(retry);}finally{busy=false;if(refreshQueued){refreshQueued=false;void load();}}
}
if(root){void load();window.addEventListener("focus",()=>{if(!root.contains(document.activeElement))void load();});new MutationObserver(()=>{if(snapshot)render();}).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});}
