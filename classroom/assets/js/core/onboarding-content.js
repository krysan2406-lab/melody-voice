// One versioned guide per role. All copy is intentionally short.
// Stable anchors are independent of rewritten routes, language and current selection.
const nav=(id)=>'.sidebar [data-onboarding-target="'+id+'"]';
const item=(selector,no,uk,ru)=>({selector,no,uk,ru});
export const guides={
 teacher:{id:"teacher-v1",steps:[
 item(nav("teacher-overview"),["Oversikt","Se dagens undervisning, elever og status på ett sted."],["Огляд","Переглядайте заняття, учнів і статистику в одному місці."],["Обзор","Смотрите занятия, учеников и статистику в одном месте."]),
 item(nav("teacher-calendar"),["Kalender","Planlegg, flytt og registrer gjennomførte timer."],["Календар","Плануйте, переносьте та реєструйте проведені уроки."],["Календарь","Планируйте, переносите и регистрируйте проведённые уроки."]),
 item(nav("teacher-students"),["Elever","Inviter elever, administrer profiler og se elevhistorikk."],["Учні","Запрошуйте учнів, керуйте профілями та переглядайте історію."],["Ученики","Приглашайте учеников, управляйте профилями и просматривайте историю."]),
 item(nav("teacher-packages"),["Undervisningspakker","Registrer betalinger og følg med på hvor mange timer som gjenstår."],["Навчальні пакети","Реєструйте оплати й контролюйте залишок уроків."],["Учебные пакеты","Регистрируйте оплату и отслеживайте остаток занятий."]),
 item(nav("teacher-materials"),["Materiell","Del noter, lyd og dokumenter med elevene dine."],["Матеріали","Діліться нотами, аудіо й документами з учнями."],["Материалы","Делитесь нотами, аудио и документами с учениками."]),
 item(nav("teacher-messages"),["Meldinger","Skriv direkte til elevene dine."],["Повідомлення","Спілкуйтеся безпосередньо з учнями."],["Сообщения","Общайтесь напрямую с учениками."]),
 item(nav("teacher-revenue"),["Inntekter","Følg betalte pakker og opptjente inntekter per elev og periode."],["Доходи","Переглядайте оплати й зароблений дохід за учнями та періодами."],["Доходы","Просматривайте оплаты и заработанный доход по ученикам и периодам."])
 ]},
 student:{id:"student-v1",steps:[
 item(nav("student-overview"),["Oversikt","Se neste time, gjenværende undervisning og oppdateringer."],["Огляд","Переглядайте наступний урок, залишок занять та оновлення."],["Обзор","Смотрите следующий урок, остаток занятий и обновления."]),
 item(nav("student-calendar"),["Kalender","Finn dato, klokkeslett og status for undervisningen."],["Календар","Знайдіть дату, час і статус занять."],["Календарь","Найдите дату, время и статус занятий."]),
 item(nav("student-lesson-room"),["Undervisningsrom","Finn riktig nettundervisning og bli med når den er tilgjengelig."],["Навчальна кімната","Знайдіть потрібний онлайн-урок і приєднайтеся, коли він доступний."],["Учебная комната","Найдите нужное онлайн-занятие и присоединитесь, когда оно доступно."]),
 item(nav("student-materials"),["Materiell","Åpne ressurser fra læreren eller del egne filer."],["Матеріали","Відкривайте ресурси вчителя або додавайте власні файли."],["Материалы","Открывайте ресурсы учителя или добавляйте свои файлы."]),
 item(nav("student-messages"),["Meldinger","Ta kontakt med læreren din direkte."],["Повідомлення","Зв’язуйтеся зі своїм викладачем."],["Сообщения","Связывайтесь со своим преподавателем."])
 ]},
 "room-teacher":{id:"room-teacher-v1",steps:[
 item("#workspace-layout-menu, .lesson-toolbar-tool[data-room-mode='video']",["Oppsett og video","Velg arbeidsoppsett eller videovisning fra verktøylinjen."],["Режими та відео","Вибирайте режим роботи або відео на панелі інструментів."],["Режимы и видео","Выбирайте рабочий режим или видео на панели инструментов."]),
 item(".lesson-toolbar-tool[data-room-mode='piano']",["Piano","Åpne det virtuelle pianoet og aktiver lyden når du vil spille."],["Піаніно","Відкрийте віртуальне піаніно й активуйте звук."],["Пианино","Откройте виртуальное пианино и активируйте звук."]),
 item(".lesson-toolbar-tool[data-room-mode='pdf']",["Noter og videoressurser","Vis noter fra biblioteket eller åpne en YouTube-video via Videoressurs."],["Ноти й відеоресурси","Показуйте ноти з бібліотеки або відкривайте YouTube через відеоресурси."],["Ноты и видеоресурсы","Показывайте ноты из библиотеки или открывайте YouTube через видеоресурсы."]),
 item("#room-fair-time",["Undervisningstid","Bekreftet felles tid lagres automatisk; kompensasjon vises i oversikten etter registrering."],["Навчальний час","Спільний підтверджений час зберігається автоматично; компенсації відображаються в огляді."],["Учебное время","Подтверждённое общее время сохраняется автоматически; компенсации отображаются в обзоре."])
 ]},
 "room-student":{id:"room-student-v1",steps:[
 item("#native-call-controls",["Kamera og mikrofon","Bruk kontrollene for å slå kamera og mikrofon av eller på."],["Камера й мікрофон","Вмикайте або вимикайте камеру та мікрофон за допомогою панелі."],["Камера и микрофон","Включайте или выключайте камеру и микрофон с помощью панели."]),
 item("#room-fair-time",["Undervisningstid","Bekreftet felles tid lagres automatisk. Se eventuelle minutter til gode i oversikten."],["Навчальний час","Спільний час зберігається автоматично. Залишок до компенсації є в огляді."],["Учебное время","Общее время сохраняется автоматически. Остаток к компенсации — в обзоре."])
 ]}
};
const englishSteps={"teacher":[["Overview","See today's lessons, students and status in one place."],["Calendar","Schedule, reschedule and record completed lessons."],["Students","Invite students, manage profiles and view their history."],["Lesson packages","Record payments and track the remaining lessons."],["Materials","Share sheet music, audio and documents with your students."],["Messages","Contact your students directly."],["Revenue","Review package payments and earnings by student and period."]],"student":[["Overview","See your next lesson, remaining lessons and updates."],["Calendar","Find lesson dates, times and status."],["Classroom","Find the correct online lesson and join when available."],["Materials","Open your teacher's resources or share your own files."],["Messages","Contact your teacher directly."]],"room-teacher":[["Layout and video","Choose a workspace layout or video view from the toolbar."],["Piano","Open the virtual piano and enable sound to play."],["Sheet music and video","Show sheet music from the library or open a YouTube video."],["Lesson time","Confirmed shared time is saved automatically; time owed appears in the overview."]],"room-student":[["Camera and microphone","Use the controls to turn your camera and microphone on or off."],["Lesson time","Confirmed shared time is saved automatically. Check the overview for time owed."]]};
for (const [role, steps] of Object.entries(englishSteps)) guides[role].steps.forEach((step,index)=>{ step.en=steps[index]; });
const ui={
 en:{"welcome":"Welcome to Melody Voice","teacher":"Explore the main teaching tools in under a minute.","student":"Explore your learning space in under a minute.","room":"Explore the classroom tools.","start":"Start tour","back":"Back","next":"Next","done":"Done","skip":"Skip","later":"Continue later","replay":"Restart tour","guide":"Tour","saved":"Progress is saved on this device. Sync will be retried.","mobile":"You can find this section in the menu.","close":"Close"},
 no:{welcome:"Velkommen til Melody Voice",teacher:"Bli kjent med lærerens viktigste verktøy på under ett minutt.",student:"Bli kjent med læringsrommet ditt på under ett minutt.",room:"Bli kjent med verktøyene i undervisningsrommet.",start:"Start omvisning",back:"Tilbake",next:"Neste",done:"Ferdig",skip:"Hopp over",later:"Fortsett senere",replay:"Start omvisning på nytt",guide:"Omvisning",saved:"Fremdriften er lagret på denne enheten. Synkronisering prøves igjen.",mobile:"Du finner dette i menyen.",close:"Lukk"},
 uk:{welcome:"Вітаємо в Melody Voice",teacher:"Познайомтеся з основними інструментами вчителя менш ніж за хвилину.",student:"Познайомтеся з навчальним простором менш ніж за хвилину.",room:"Познайомтеся з інструментами навчальної кімнати.",start:"Почати екскурсію",back:"Назад",next:"Далі",done:"Завершити",skip:"Пропустити",later:"Продовжити пізніше",replay:"Повторити екскурсію",guide:"Екскурсія",saved:"Прогрес збережено на цьому пристрої. Синхронізація повториться.",mobile:"Цей розділ є в меню.",close:"Закрити"},
 ru:{welcome:"Добро пожаловать в Melody Voice",teacher:"Познакомьтесь с основными инструментами преподавателя менее чем за минуту.",student:"Познакомьтесь с учебным пространством менее чем за минуту.",room:"Познакомьтесь с инструментами учебной комнаты.",start:"Начать экскурсию",back:"Назад",next:"Далее",done:"Завершить",skip:"Пропустить",later:"Продолжить позже",replay:"Повторить экскурсию",guide:"Экскурсия",saved:"Прогресс сохранён на этом устройстве. Синхронизация повторится.",mobile:"Этот раздел находится в меню.",close:"Закрыть"}
};
export function localeFor(lang){return lang?.toLowerCase().startsWith("en")?"en":lang?.toLowerCase().startsWith("uk")?"uk":lang?.toLowerCase().startsWith("ru")?"ru":"no";}
export function tourCopy(lang){return ui[localeFor(lang)];}
export function normalizeProgress(row,length){
 const status=["completed","skipped","in_progress"].includes(row?.status)?row.status:"in_progress";
 return {status,step:Math.max(0,Math.min(length,Number.isInteger(row?.step)?row.step:0))};
}
export function terminal(status){return status==="completed"||status==="skipped";}
export function placement(target,viewport,card,gap=20){
 const {width:w,height:h}=viewport, cw=Math.min(card.width,w-24),ch=Math.min(card.height,h-24);
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 if(!target)return {left:(w-cw)/2,top:Math.max(12,(h-ch)/2)};
 const r=target;
 if(r.right+gap+cw<=w-12)return {left:r.right+gap,top:clamp(r.top+(r.height-ch)/2,12,h-ch-12)};
 if(r.left-gap-cw>=12)return {left:r.left-gap-cw,top:clamp(r.top+(r.height-ch)/2,12,h-ch-12)};
 const below=h-r.bottom,above=r.top;
 return {left:(w-cw)/2,top:below>=ch+gap?Math.min(r.bottom+gap,h-ch-12):above>=ch+gap?r.top-ch-gap:below>=above?h-ch-12:12};
}
