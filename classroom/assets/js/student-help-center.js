import { escapeHtml as esc } from "./core/security.js";

const copy={
 en:{"title":"Help and support","faq":"Frequently asked questions","search":"What do you need help with?","searchLabel":"Search the help centre","category":"Choose a topic","all":"All","account":"Account","lessons":"Lessons","materials":"Materials","messagesCat":"Messages","technicalCat":"Technical","count":"Questions","empty":"No results. Try another search or select all topics.","reset":"Show all questions","still":"Still need help?","teacher":"Contact your teacher","teacherDesc":"For questions about lessons, packages or shared materials.","messages":"Open messages","technical":"Technical support","techDesc":"For technical problems not resolved by the guidance.","email":"Send an email","privacy":"Describe the problem, page, device and browser. Do not send passwords, payment details or sensitive personal information.","calendar":"Open calendar","library":"Open materials","room":"Open classroom","settings":"Open settings","overview":"Open overview","subject":"Help with Melody Voice Classroom","emailBody":"Hello!\n\nProblem:\nClassroom page:\nDevice and browser:\nSteps to reproduce:\n\n"},
 no:{title:"Hjelp og støtte",faq:"Vanlige spørsmål",search:"Hva trenger du hjelp med?",searchLabel:"Søk i hjelpesenteret",category:"Velg tema",all:"Alle",account:"Konto",lessons:"Undervisning",materials:"Materiell",messagesCat:"Meldinger",technicalCat:"Teknisk",count:"Spørsmål",empty:"Ingen treff. Prøv et annet søkeord eller velg alle temaer.",reset:"Vis alle spørsmål",still:"Fant du ikke svaret?",teacher:"Kontakt læreren",teacherDesc:"For spørsmål om timer, pakker, undervisning eller delte materialer.",messages:"Åpne meldinger",technical:"Teknisk support",techDesc:"For tekniske problemer som ikke ble løst med veiledningen.",email:"Send e-post",privacy:"Beskriv problemet, siden, enheten og nettleseren. Ikke send passord, betalingsopplysninger eller sensitive personopplysninger.",calendar:"Åpne kalenderen",library:"Åpne materiell",room:"Åpne undervisningsrommet",settings:"Åpne innstillinger",overview:"Åpne oversikten",subject:"Hjelp med Melody Voice Classroom",emailBody:"Hei!\n\nProblem:\nSide i Classroom:\nEnhet og nettleser:\nTrinn for å gjenskape problemet:\n\n"},
 uk:{title:"Допомога та підтримка",faq:"Поширені запитання",search:"З чим вам потрібна допомога?",searchLabel:"Пошук у довідковому центрі",category:"Обрати тему",all:"Усі",account:"Акаунт",lessons:"Уроки",materials:"Матеріали",messagesCat:"Повідомлення",technicalCat:"Технічне",count:"Запитань",empty:"Нічого не знайдено. Спробуйте інший запит або оберіть усі теми.",reset:"Показати всі запитання",still:"Не знайшли відповіді?",teacher:"Зв’язатися з викладачем",teacherDesc:"Питання щодо занять, пакетів, навчання або отриманих матеріалів.",messages:"Відкрити повідомлення",technical:"Технічна підтримка",techDesc:"Якщо інструкції не допомогли вирішити технічну проблему.",email:"Написати листа",privacy:"Опишіть проблему, сторінку, пристрій і браузер. Не надсилайте паролі, платіжні або конфіденційні дані.",calendar:"Відкрити календар",library:"Відкрити матеріали",room:"Відкрити навчальну кімнату",settings:"Відкрити налаштування",overview:"Відкрити огляд",subject:"Допомога з Melody Voice Classroom",emailBody:"Вітаю!\n\nПроблема:\nСторінка Classroom:\nПристрій і браузер:\nКроки для відтворення помилки:\n\n"},
 ru:{title:"Помощь и поддержка",faq:"Частые вопросы",search:"С чем нужна помощь?",searchLabel:"Поиск в справочном центре",category:"Выбрать тему",all:"Все",account:"Аккаунт",lessons:"Уроки",materials:"Материалы",messagesCat:"Сообщения",technicalCat:"Техническое",count:"Вопросов",empty:"Ничего не найдено. Попробуйте другой запрос или выберите все темы.",reset:"Показать все вопросы",still:"Не нашли ответ?",teacher:"Связаться с преподавателем",teacherDesc:"Вопросы об уроках, пакетах, обучении или полученных материалах.",messages:"Открыть сообщения",technical:"Техническая поддержка",techDesc:"Если инструкции не помогли решить техническую проблему.",email:"Написать письмо",privacy:"Опишите проблему, страницу, устройство и браузер. Не отправляйте пароли, платёжные или конфиденциальные данные.",calendar:"Открыть календарь",library:"Открыть материалы",room:"Открыть учебную комнату",settings:"Открыть настройки",overview:"Открыть обзор",subject:"Помощь с Melody Voice Classroom",emailBody:"Здравствуйте!\n\nПроблема:\nСтраница Classroom:\nУстройство и браузер:\nШаги для воспроизведения ошибки:\n\n"}
};
// Each question gives practical steps, then a relevant route instead of duplicating support requests.
const articles=[
 ["login","account","",[
  ["Jeg får ikke logget inn","Bruk e-postadressen som læreren inviterte deg med. Kontroller passordet og at du bruker elevinnloggingen. Hvis du ikke kjenner passordet, eller invitasjonen ikke fungerer, kontakt læreren eller teknisk support. Ikke send passordet ditt.","passord innlogging e-post invitasjon"],
  ["Не можу увійти до акаунта","Використайте пошту, на яку викладач надіслав запрошення. Перевірте пароль і що ви входите саме як учень. Якщо пароль невідомий або запрошення не працює, зверніться до викладача чи підтримки. Не надсилайте пароль.","пароль логін пошта запрошення"],
  ["Не могу войти в аккаунт","Используйте почту, на которую преподаватель отправил приглашение. Проверьте пароль и что входите как ученик. Если пароль неизвестен или приглашение не работает, обратитесь к преподавателю либо в поддержку. Не отправляйте пароль.","пароль логин почта приглашение"]]],
 ["missing-lesson","lessons","calendar",[
  ["Jeg finner ikke en time i kalenderen","Åpne Kalender, velg riktig måned eller uke og trykk på datoen. Kontroller at du er på riktig elevkonto. Hvis den avtalte timen fortsatt mangler, spør læreren via Meldinger.","tid dato booking kalender"],
  ["Не бачу уроку в календарі","Відкрийте календар, виберіть потрібний місяць або тиждень і дату. Переконайтеся, що ви у своєму акаунті. Якщо узгоджений урок відсутній, напишіть викладачу.","дата час розклад"],
  ["Не вижу урок в календаре","Откройте календарь, выберите нужный месяц или неделю и дату. Убедитесь, что вошли в свой аккаунт. Если согласованный урок отсутствует, напишите преподавателю.","дата время расписание"]]],
 ["reschedule","lessons","messages",[
  ["Hvordan flytter eller avlyser jeg en time?","Send en melding til læreren med timen du vil endre og ønsket tidspunkt. Læreren oppdaterer kalenderen. Du kan se endringen under Endringer i undervisningen på oversikten.","flytte avbestille avlyse endring"],
  ["Як перенести або скасувати урок?","Напишіть викладачу, який урок потрібно змінити та який час вам підходить. Викладач оновить календар. Зміна з’явиться в історії змін уроків на головній сторінці.","перенесення скасування зміна"],
  ["Как перенести или отменить урок?","Напишите преподавателю, какой урок нужно изменить и какое время подходит. Преподаватель обновит календарь. Изменение появится в истории изменений уроков на главной странице.","перенос отмена изменение"]]],
 ["package","lessons","overview",[
  ["Hvor ser jeg hvor mange timer jeg har igjen?","På Oversikt finner du Min pakke, som viser antall gjennomførte og gjenstående timer. Hvis tallene ikke stemmer med avtalen din, kontakt læreren.","pakke betaling timer saldo"],
  ["Де подивитися залишок уроків у пакеті?","На головній сторінці блок «Мій пакет» показує проведені та залишкові заняття. Якщо дані не відповідають домовленості, зверніться до викладача.","пакет уроки залишок оплата"],
  ["Где посмотреть остаток уроков в пакете?","На главной странице блок «Мой пакет» показывает проведённые и оставшиеся занятия. Если данные не соответствуют договорённости, обратитесь к преподавателю.","пакет уроки остаток оплата"]]],
 ["join","lessons","room",[
  ["Hvordan blir jeg med i en digital time?","Åpne Undervisningsrom når du har time. Kontroller navn, kamera og mikrofon i forhåndsvisningen. Tillat tilgang i nettleseren når du blir spurt, og bli med i rommet.","video nettundervisning møte jitsi"],
  ["Як приєднатися до онлайн-уроку?","Під час уроку відкрийте навчальну кімнату. Перевірте ім’я, камеру та мікрофон у попередньому перегляді. Дозвольте доступ у браузері та приєднайтеся.","відео онлайн заняття зустріч"],
  ["Как присоединиться к онлайн-уроку?","Во время урока откройте учебную комнату. Проверьте имя, камеру и микрофон в предварительном просмотре. Разрешите доступ в браузере и присоединитесь.","видео онлайн занятие встреча"]]],
 ["camera","technicalCat","room",[
  ["Kamera eller mikrofon fungerer ikke","Kontroller at kamera og mikrofon er slått på i rommet. Åpne nettstedets tillatelser i nettleseren og tillat kamera og mikrofon. Velg riktig enhet i forhåndsvisningen og lukk andre apper som bruker den. Last inn rommet på nytt.","ingen lyd bilde mikrofon kamera tilgang"],
  ["Не працює камера або мікрофон","Перевірте, чи увімкнені камера та мікрофон у кімнаті. У дозволах сайту в браузері надайте доступ. Виберіть правильний пристрій у попередньому перегляді та закрийте інші програми, які його використовують. Перезавантажте кімнату.","звук відео мікрофон камера дозволи"],
  ["Не работает камера или микрофон","Проверьте, включены ли камера и микрофон в комнате. В разрешениях сайта в браузере предоставьте доступ. Выберите нужное устройство в предварительном просмотре и закройте другие программы, которые его используют. Перезагрузите комнату.","звук видео микрофон камера разрешения"]]],
 ["receive","materials","library",[
  ["Hvor finner jeg materialer fra læreren?","Åpne Materiell og velg Fra læreren. Velg Nye for ressurser du ikke har åpnet eller lastet ned. Hvis en ressurs mangler, oppdater siden og spør læreren om den er delt med elevkontoen din.","pdf noter filer motta nye"],
  ["Де знайти матеріали від викладача?","Відкрийте матеріали й оберіть «Від викладача». Фільтр «Нові» показує ресурси, які ви ще не відкривали або не завантажували. Якщо ресурсу немає, оновіть сторінку й уточніть у викладача, чи він поділився ним з вашим акаунтом.","файли pdf ноти отримані нові"],
  ["Где найти материалы от преподавателя?","Откройте материалы и выберите «От преподавателя». Фильтр «Новые» показывает ресурсы, которые вы ещё не открывали или не скачивали. Если ресурса нет, обновите страницу и уточните у преподавателя, поделился ли он им с вашим аккаунтом.","файлы pdf ноты полученные новые"]]],
 ["upload","materials","library",[
  ["Hvordan sender jeg en fil til læreren?","Åpne Materiell og velg Legg til materiell. Velg eller dra inn filen, angi fag og tittel, og legg eventuelt til en kommentar. Velg Send til læreren. Filen vises under Mine filer. Maksimal filstørrelse er 50 MB.","laste opp lyd opptak video noter"],
  ["Як надіслати файл викладачу?","Відкрийте матеріали й натисніть «Додати матеріал». Виберіть або перетягніть файл, указавши предмет і назву. За бажанням додайте коментар. Натисніть «Надіслати викладачу». Файл з’явиться в «Мої файли». Максимальний розмір — 50 МБ.","завантажити аудіо запис відео ноти"],
  ["Как отправить файл преподавателю?","Откройте материалы и нажмите «Добавить материал». Выберите или перетащите файл, укажите предмет и название. При желании добавьте комментарий. Нажмите «Отправить преподавателю». Файл появится в «Мои файлы». Максимальный размер — 50 МБ.","загрузить аудио запись видео ноты"]]],
 ["file-error","materials","library",[
  ["Jeg kan ikke åpne eller laste opp en fil","Kontroller at filen ikke er tom, er under eller lik 50 MB og har et støttet format: dokumenter, noter, MIDI, lyd, video, bilder eller arkiv. Vent til opplastingen er ferdig. Hvis nedlastingen feiler, oppdater siden og prøv igjen med stabil forbindelse.","format fil størrelse pdf zip download"],
  ["Не можу відкрити або завантажити файл","Перевірте, що файл не порожній, має розмір до 50 МБ і підтримуваний формат: документи, ноти, MIDI, аудіо, відео, зображення або архіви. Дочекайтеся завершення завантаження. Якщо не вдалося скачати файл, оновіть сторінку й повторіть спробу зі стабільним з’єднанням.","розмір формат файл pdf zip"],
  ["Не могу открыть или загрузить файл","Проверьте, что файл не пустой, размером до 50 МБ и поддерживаемого формата: документы, ноты, MIDI, аудио, видео, изображения или архивы. Дождитесь завершения загрузки. Если не удалось скачать файл, обновите страницу и повторите попытку со стабильным соединением.","размер формат файл pdf zip"]]],
 ["messages","messagesCat","messages",[
  ["Jeg ser ikke meldinger fra læreren","Åpne Meldinger direkte fra menyen. Kontroller at du bruker riktig elevkonto og oppdater siden. Hvis meldingen fortsatt mangler, spør læreren om den er sendt til din konto.","chat innboks meldinger"],
  ["Не бачу повідомлень від викладача","Відкрийте повідомлення безпосередньо з меню. Перевірте, що ви у своєму акаунті, й оновіть сторінку. Якщо повідомлення немає, уточніть у викладача, чи він надіслав його на ваш акаунт.","чат лист повідомлення"],
  ["Не вижу сообщений от преподавателя","Откройте сообщения непосредственно из меню. Проверьте, что вошли в свой аккаунт, и обновите страницу. Если сообщения нет, уточните у преподавателя, отправил ли он его на ваш аккаунт.","чат письмо сообщения"]]],
 ["notifications","messagesCat","settings",[
  ["Hvordan får jeg e-postvarsler om nye meldinger?","Åpne Innstillinger og Varsler. Slå på Nye meldinger på e-post. Kontroller e-postadressen din og søppelpostmappen hvis du ikke mottar varsler. Meldinger finnes også i Classroom.","e-post varsel spam notifikasjon"],
  ["Як отримувати сповіщення про нові повідомлення?","Відкрийте налаштування та розділ сповіщень. Увімкніть нові повідомлення електронною поштою. Перевірте адресу та папку спаму, якщо листи не надходять. Повідомлення також доступні в Classroom.","email пошта спам сповіщення"],
  ["Как получать уведомления о новых сообщениях?","Откройте настройки и раздел уведомлений. Включите новые сообщения по электронной почте. Проверьте адрес и папку спама, если письма не приходят. Сообщения также доступны в Classroom.","email почта спам уведомления"]]],
 ["appearance","account","settings",[
  ["Hvordan endrer jeg språk eller tema?","Bruk språkmenyen i topplinjen for å velge norsk, ukrainsk eller russisk. Bytt mellom lyst og mørkt tema med temaikonet øverst eller under Innstillinger.","språk mørk lys tema"],
  ["Як змінити мову або тему?","У меню мови вгорі виберіть норвезьку, українську або російську. Перемикайте світлу й темну тему кнопкою вгорі або в налаштуваннях.","мова темна світла тема"],
  ["Как изменить язык или тему?","В меню языка вверху выберите норвежский, украинский или русский. Переключайте светлую и тёмную тему кнопкой вверху или в настройках.","язык тёмная светлая тема"]]],
 ["page","technicalCat","",[
  ["En side åpnes ikke eller henger","Last inn siden på nytt. Kontroller internettforbindelsen og prøv en oppdatert nettleser. Lukk andre faner hvis enheten er treg, og prøv å logge inn på nytt. Hvis feilen fortsetter, kontakt teknisk support med siden og feilmeldingen.","feil blank fryser lastes nettleser"],
  ["Сторінка не відкривається або зависає","Оновіть сторінку. Перевірте інтернет-з’єднання і спробуйте актуальну версію браузера. Закрийте зайві вкладки, якщо пристрій працює повільно, і увійдіть повторно. Якщо помилка залишається, напишіть підтримці, указавши сторінку й текст помилки.","помилка зависає браузер"],
  ["Страница не открывается или зависает","Обновите страницу. Проверьте интернет-соединение и попробуйте актуальную версию браузера. Закройте лишние вкладки, если устройство работает медленно, и войдите снова. Если ошибка остаётся, напишите в поддержку, указав страницу и текст ошибки.","ошибка зависает браузер"]]]
];
const englishArticles = {"login":["I can't sign in","Use the email address your teacher invited you with and check your password. If you cannot access your account or the invitation, contact your teacher or technical support. Never send your password.","password login email invitation"],"missing-lesson":["I can't find a lesson in the calendar","Open the calendar and check the selected date. If your lesson is missing, contact your teacher to confirm the schedule.","calendar missing lesson"],"reschedule":["How do I reschedule or cancel a lesson?","Contact your teacher through Messages to discuss rescheduling or cancelling. Your teacher can update the calendar.","reschedule cancel lesson"],"package":["Where can I see my remaining lessons?","On the overview page, My package shows completed and remaining lessons. Contact your teacher if the balance looks incorrect.","package balance payment"],"join":["How do I join an online lesson?","Open Classroom when it is time for your lesson. Check your name, camera and microphone, allow browser access if prompted, and join the room.","online video meeting"],"camera":["My camera or microphone is not working","Check that the camera and microphone are enabled, allow the site to use them in your browser, and select the correct device. Close other apps using them and reload the room.","audio video microphone camera permissions"],"receive":["Where are my teacher's materials?","Open Materials and choose From your teacher. New shows resources you have not opened or downloaded. If something is missing, refresh the page and ask your teacher whether it was shared with you.","files pdf sheet music"],"upload":["How do I send a file to my teacher?","Open Materials and choose Add material. Select or drag in a file, add a subject and title, then choose Send to teacher. The maximum file size is 50 MB.","upload audio video files"],"file-error":["I can't open or upload a file","Check the file type, size and internet connection. Try again or ask your teacher to share the file again if you still cannot open it.","file upload download error"],"messages":["I can't see messages from my teacher","Open Messages and check that you are signed in to the correct account. Refresh the page and contact your teacher if the message is still missing.","messages missing"],"notifications":["How do I receive email notifications?","Open Settings and find the email notification preference. Enable it and check your spam folder if a notification does not arrive.","email notifications"],"appearance":["How do I change language or theme?","Use the language and theme controls at the top of the page, or open Settings. Your choice is saved in this browser.","language theme dark light"],"page":["A page won't open or is stuck","Refresh the page and check your internet connection. If the problem continues, contact support and describe the page, device, browser and steps you took.","page stuck browser error"]};
for(const article of articles) article[3].push(englishArticles[article[0]]);
const routes={calendar:"./student-calendar.html",library:"./student-materials.html",messages:"./student-messages.html",room:"./student-lesson-room.html",settings:"./settings.html",overview:"./dashboard.html"};
const categories=["all","account","lessons","materials","messagesCat","technicalCat"];
const $=id=>document.getElementById(id);
const lang=()=>document.documentElement.lang.split("-")[0];
const t=()=>copy[lang()]||copy.no;
const idx=()=>({no:0,uk:1,ru:2,en:3})[lang()]??0;
const normalize=value=>String(value).toLocaleLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"");
let category="all", expanded=false, openId=null, rendered=false, resultAnimation=null, contentAnimation=null;
const search=$("helpSearch"),list=$("helpFaqList"),filters=$("helpFilters"),panel=$("helpFaqPanel"),toggle=$("helpFaqToggle"),results=$("helpFaqResults");
const motion=()=>!window.matchMedia("(prefers-reduced-motion: reduce)").matches && typeof Element.prototype.animate==="function";
function setExpanded(value){
  expanded=value;
  if(!value&&panel.contains(document.activeElement))toggle.focus();
  toggle.setAttribute("aria-expanded",String(value));
  panel.classList.toggle("is-expanded",value);
  panel.inert=!value;
  panel.setAttribute("aria-hidden",String(!value));
}
function setAnswer(id){
  openId=openId===id?null:id;
  list.querySelectorAll(".support-faq-item").forEach(item=>{
    const active=item.dataset.faq===openId;
    const button=item.querySelector(".support-question");
    const answer=item.querySelector(".support-answer-frame");
    button.setAttribute("aria-expanded",String(active));
    item.classList.toggle("is-open",active);
    answer.inert=!active;
    answer.setAttribute("aria-hidden",String(!active));
  });
}
function render({animate=false}={}){
  const c=t();
  const terms=normalize(search.value).trim().split(/\s+/).filter(Boolean);
  const previousHeight=results.getBoundingClientRect().height;
  resultAnimation?.cancel();contentAnimation?.cancel();
  const shown=articles.filter(article=>{
    const [q,a,keywords]=article[3][idx()];
    const haystack=normalize([q,a,keywords,c[article[1]]].join(" "));
    return (category==="all"||category===article[1])&&terms.every(term=>haystack.includes(term));
  });
  if(!shown.some(article=>article[0]===openId))openId=null;
  for(const button of filters.querySelectorAll("button"))button.setAttribute("aria-pressed",String(button.dataset.category===category));
  list.innerHTML=shown.map(([id,cat,route,translations])=>{
    const [question,answer]=translations[idx()],active=id===openId;
    const action=route?'<a class="support-article-link" href="'+routes[route]+'">'+esc(c[route])+'</a>':"";
    return '<article class="support-faq-item'+(active?' is-open':'')+'" data-faq="'+id+'"><h3><button type="button" class="support-question" id="help-question-'+id+'" aria-expanded="'+active+'" aria-controls="help-answer-'+id+'"><span>'+esc(question)+'</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></h3><div class="support-answer-frame" id="help-answer-'+id+'" role="region" aria-labelledby="help-question-'+id+'" aria-hidden="'+(!active)+'"'+(active?'':' inert')+'><div class="support-answer-inner"><div class="support-answer"><p>'+esc(answer)+'</p>'+action+'</div></div></div></article>';
  }).join("");
  $("helpCount").textContent=c.count+": "+shown.length;
  $("helpEmpty").hidden=shown.length>0;
  if(animate&&rendered&&expanded&&motion()){
    const nextHeight=results.getBoundingClientRect().height;
    if(previousHeight>0&&Math.abs(previousHeight-nextHeight)>1)resultAnimation=results.animate([{height:previousHeight+"px",overflow:"hidden"},{height:nextHeight+"px",overflow:"hidden"}],{duration:440,easing:"cubic-bezier(.22,.7,.25,1)"});
    const content=shown.length?list:$("helpEmpty");
    contentAnimation=content.animate([{opacity:0,transform:"translateY(5px)"},{opacity:1,transform:"translateY(0)"}],{duration:340,easing:"cubic-bezier(.22,.7,.25,1)"});
  }
  rendered=true;
}
function localize(){
  const c=t();
  document.querySelectorAll("[data-help-text]").forEach(node=>{node.textContent=c[node.dataset.helpText]||node.textContent;});
  search.placeholder=c.search;search.setAttribute("aria-label",c.searchLabel);
  filters.setAttribute("aria-label",c.category);
  filters.innerHTML=categories.map(key=>'<button type="button" data-category="'+key+'" aria-pressed="'+String(category===key)+'">'+esc(c[key])+'</button>').join("");
  $("helpEmail").href="mailto:melodyvoice.no@mail.com?subject="+encodeURIComponent(c.subject)+"&body="+encodeURIComponent(c.emailBody);
  document.title=c.title+" | Melody Voice Classroom";
  render();
}
toggle.addEventListener("click",()=>setExpanded(!expanded));
filters.addEventListener("click",event=>{
  const button=event.target.closest("[data-category]");
  if(!button)return;
  const changed=category!==button.dataset.category;
  category=button.dataset.category;
  if(changed){openId=null;render({animate:true});}
  setExpanded(true);
});
list.addEventListener("click",event=>{
  const button=event.target.closest(".support-question");
  if(!button)return;
  resultAnimation?.cancel();contentAnimation?.cancel();
  setAnswer(button.closest("[data-faq]").dataset.faq);
});
search.addEventListener("input",()=>{
  openId=null;
  render({animate:true});
  if(search.value.trim())setExpanded(true);
});
$("helpReset").addEventListener("click",()=>{category="all";search.value="";openId=null;render({animate:true});setExpanded(true);search.focus();});
window.addEventListener("classroom-language-change",localize);
localize();setExpanded(false);
