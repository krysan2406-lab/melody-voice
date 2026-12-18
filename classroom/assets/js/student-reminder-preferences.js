import {supabase} from "./core/supabase-client.js";
import {getStudentContext} from "./student-auth-context.js?v=20261218-bodyemailfix1";
const $=id=>document.getElementById(id);
(()=>{
const enabled=$("lessonReminderEnabled"),minutes=$("lessonReminderMinutes"),status=$("lessonReminderStatus");
// The reminder module is shared by student-facing shells; pages without the
// reminder controls must not throw during module initialization.
if(!enabled||!minutes||!status)return;
const copy={
 en:["Lesson reminder","Get an email before your next lesson.","Remind me","minutes","Loading notification preferences…","The reminder is enabled.","The reminder is off.","Saving…","Could not load your preferences. Refresh the page and try again.","Could not save your preference. Please try again."],
 no:["Påminnelse før undervisning","Få en e-post før neste time.","Påminnelse før timen","minutter","Laster varslingsvalg fra kontoen…","Påminnelsen er aktivert.","Påminnelsen er slått av.","Lagrer…","Kunne ikke hente varslingsvalg. Oppdater siden og prøv igjen.","Kunne ikke lagre valget. Prøv igjen."],
 uk:["Нагадування перед уроком","Отримуйте лист перед наступним заняттям.","Нагадати за","хвилин","Завантаження налаштувань…","Нагадування увімкнено.","Нагадування вимкнено.","Збереження…","Не вдалося завантажити налаштування. Оновіть сторінку.","Не вдалося зберегти. Спробуйте ще."],
 ru:["Напоминание перед уроком","Получайте письмо перед следующим занятием.","Напомнить за","минут","Загрузка настроек…","Напоминание включено.","Напоминание выключено.","Сохранение…","Не удалось загрузить настройки. Обновите страницу.","Не удалось сохранить. Попробуйте ещё."]
};
const locale=()=>Object.hasOwn(copy,document.documentElement.lang)?document.documentElement.lang:"no";
let context=null,saved={enabled:true,minutes:15},statusKey=4,busy=true,storedLocale="no";
function render(){
 const c=copy[locale()];$("reminderTitle").textContent=c[0];$("reminderDescription").textContent=c[1];$("reminderLeadLabel").textContent=c[2];
 for(const option of minutes.options)option.textContent=option.value+" "+c[3];
 status.textContent=c[statusKey];status.dataset.error=String(statusKey>=8);
 enabled.disabled=busy||!context;minutes.disabled=busy||!context||!enabled.checked;
 minutes.dispatchEvent(new Event("settings-sync"));
}
async function init(){
 try{context=await getStudentContext();if(!context?.userId)throw Error("No student");
  const {data,error}=await supabase.from("notification_preferences").select("email_lesson_reminders_enabled,lesson_reminder_minutes,lesson_reminder_locale").eq("user_id",context.userId).maybeSingle();if(error)throw error;
  storedLocale=data?.lesson_reminder_locale||"no"; saved={enabled:data?.email_lesson_reminders_enabled??true,minutes:data?.lesson_reminder_minutes??15};enabled.checked=saved.enabled;minutes.value=String(saved.minutes);statusKey=enabled.checked?5:6;busy=false;
 }catch{context=null;statusKey=8;}render();
}
async function save(){
 if(!context||busy)return;
 const next={enabled:enabled.checked,minutes:Number(minutes.value)};
 if(![15,30,60].includes(next.minutes))return;
 busy=true;statusKey=7;render();
 try{
  const {error}=await supabase.from("notification_preferences").upsert({user_id:context.userId,email_lesson_reminders_enabled:next.enabled,lesson_reminder_minutes:next.minutes,lesson_reminder_locale:locale()==='en'?storedLocale:locale()},{onConflict:"user_id"});if(error)throw error;
  saved=next;if(locale()!=='en')storedLocale=locale();statusKey=next.enabled?5:6;
 }catch{enabled.checked=saved.enabled;minutes.value=String(saved.minutes);statusKey=9;}finally{busy=false;render();}
}
enabled.addEventListener("change",save);minutes.addEventListener("change",save);
window.addEventListener("classroom-language-change",render);
render();void init();
})();
