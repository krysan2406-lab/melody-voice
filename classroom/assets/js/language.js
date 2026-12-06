(() => {
  const LANGUAGE_KEY = 'melodyVoiceLanguage';
  const LANGUAGE_CODES = { no: 'NO', uk: 'UA', ru: 'RU' };

  const dictionaries = {
    no: {
      "FULL KALENDER":"FULL KALENDER",
      "Timeplan for undervisningen":"Timeplan for undervisningen",
      "Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.":"Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.",
      "Måned":"Måned","Uke":"Uke","Dag":"Dag","I dag":"I dag","Kommende timer":"Kommende timer",
      "Ingen timer denne dagen.":"Ingen timer denne dagen.","Tilbake til oversikten":"Tilbake til oversikten",
      "Online":"Online",
    },
    uk: {
      "FULL KALENDER":"ПОВНИЙ КАЛЕНДАР",
      "Timeplan for undervisningen":"Розклад занять",
      "Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.":"Тут відображаються всі заплановані заняття: учень, дата, час і тривалість.",
      "Måned":"Місяць","Uke":"Тиждень","Dag":"День","I dag":"Сьогодні","Kommende timer":"Найближчі заняття",
      "Ingen timer denne dagen.":"На цей день занять немає.","Tilbake til oversikten":"Назад до огляду",
      "Online":"Онлайн",
      "TEACHER STUDIO":"КАБІНЕТ ВИКЛАДАЧА",
      "CALENDAR":"КАЛЕНДАР",
      "FULL KALENDER":"ПОВНИЙ КАЛЕНДАР",
      "Timeplan for undervisningen":"Розклад занять",
      "Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.":"Тут відображаються всі заплановані заняття: учень, дата, час і тривалість.",
      "Tilbake til oversikten":"Назад до огляду",
      "DEMO-LÆRER":"ДЕМО-ВИКЛАДАЧ",
      "Demo — eksempeldata":"Демо — тестові дані",
      "Elever og timer er kun eksempeldata. Ingen personlig informasjon lagres.":"Учні та заняття наведені лише як приклад. Особисті дані не зберігаються.",
      "Legg til time":"Додати заняття",
      "I dag":"Сьогодні","Måned":"Місяць","Uke":"Тиждень","Dag":"День",
      "Kommende timer":"Найближчі заняття",
      "KOMMENDE UNDERVISNING":"НАЙБЛИЖЧІ ЗАНЯТТЯ",
      "Mandag":"Понеділок","Tirsdag":"Вівторок","Onsdag":"Середа","Torsdag":"Четвер",
      "Fredag":"П’ятниця","Lørdag":"Субота","Søndag":"Неділя",
      "Ingen timer denne dagen.":"На цей день занять немає.",
      "Online":"Онлайн",
      "Legg til online-time":"Додати онлайн-заняття",
      "Velg elev og tidspunkt for den nye undervisningstimen.":"Оберіть учня та час нового заняття.",
      "Elev":"Учень","Velg elev":"Оберіть учня","Velg hvem timen er for":"Оберіть, для кого це заняття",
      "Varighet":"Тривалість","Dato":"Дата","Starttid":"Час початку",
      "Avbryt":"Скасувати","Lagre time":"Зберегти заняття",
      "Velg dato":"Оберіть дату","Nullstill":"Очистити",
      "Fyll ut alle feltene.":"Заповніть усі поля.",
      "Dette tidspunktet overlapper med en annen time. Velg et annet tidspunkt.":"Цей час перетинається з іншим заняттям. Оберіть інший час.",
      "Forrige måned":"Попередній місяць","Neste måned":"Наступний місяць",
      "TEACHER STUDIO · ONLINE":"КАБІНЕТ ВИКЛАДАЧА · ОНЛАЙН",
      "Vokalteknikk":"Вокальна техніка","Repertoar":"Репертуар","Pust og støtte":"Дихання та опора",
      "Tilbake":"Назад","DEMO":"ДЕМО","min":"хв",
      "· Elever og timer er kun eksempeldata. Ingen personlig informasjon lagres.":"· Учні та заняття наведені лише як приклад. Особисті дані не зберігаються.",
      "TEACHER STUDIO · DEMONSTRASJON":"КАБІНЕТ ВИКЛАДАЧА · ДЕМО",
      "Vokalpedagog":"Викладач вокалу",
    },
    ru: {
      "FULL KALENDER":"ПОЛНЫЙ КАЛЕНДАРЬ",
      "Timeplan for undervisningen":"Расписание занятий",
      "Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.":"Здесь отображаются все запланированные занятия: ученик, дата, время и длительность.",
      "Måned":"Месяц","Uke":"Неделя","Dag":"День","I dag":"Сегодня","Kommende timer":"Ближайшие занятия",
      "Ingen timer denne dagen.":"На этот день занятий нет.","Tilbake til oversikten":"Назад к обзору",
      "Online":"Онлайн",

      "FULL KALENDER":"ПОЛНЫЙ КАЛЕНДАРЬ",
      "Timeplan for undervisningen":"Расписание занятий",
      "Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.":"Здесь отображаются все запланированные занятия: ученик, дата, время и длительность.",
      "Måned":"Месяц","Uke":"Неделя","Dag":"День","I dag":"Сегодня","Kommende timer":"Ближайшие занятия",
      "Ingen timer denne dagen.":"На этот день занятий нет.","Tilbake til oversikten":"Назад к обзору",
      "Online":"Онлайн",

      'Melody Voice Classroom | Et rom for å finne tonen':'Melody Voice Classroom | Пространство, чтобы найти свой голос',
      'Elevoversikt | Melody Voice Classroom':'Обзор ученика | Melody Voice Classroom',
      'Undervisningsrom | Melody Voice Classroom':'Учебная комната | Melody Voice Classroom',
      'Logg inn | Melody Voice Classroom':'Вход | Melody Voice Classroom',
      'Innstillinger | Melody Voice Classroom':'Настройки | Melody Voice Classroom',
      'Hopp til hovedinnhold':'Перейти к основному содержанию',
      'Hopp til innhold':'Перейти к содержанию',
      'Velg språk':'Выбрать язык',
      'PERSONLIG SANGUNDERVISNING':'ИНДИВИДУАЛЬНОЕ ОБУЧЕНИЕ ВОКАЛУ',
      'PRIVAT FORHÅNDSVISNING':'ПРИВАТНЫЙ ПРОСМОТР',
      'LOGG INN':'ВОЙТИ',
      'MELODY VOICE · ONLINE STUDIO':'MELODY VOICE · ОНЛАЙН-СТУДИЯ',
      'Et rom for å':'Пространство, чтобы',
      'finne tonen.':'найти свой голос.',
      'Et rolig, personlig rom for sangundervisning — der du og stemmen din får plass.':'Спокойное личное пространство для занятий вокалом, где есть место вам и вашему голосу.',
      'DITT PERSONLIGE UNDERVISNINGSROM':'ВАШЕ ЛИЧНОЕ УЧЕБНОЕ ПРОСТРАНСТВО',
      'Velkommen til Classroom':'Добро пожаловать в Classroom',
      'DIGITALT LÆRINGSROM':'ЦИФРОВОЕ УЧЕБНОЕ ПРОСТРАНСТВО',
      'MELODY VOICE CLASSROOM':'MELODY VOICE CLASSROOM',
      'ET TRYGT ROM FOR UTVIKLING':'БЕЗОПАСНОЕ ПРОСТРАНСТВО ДЛЯ РАЗВИТИЯ',
      'Alona Krysan':'Алона Крысан',
      'Din sanglærer':'Ваш преподаватель вокала',
      'DITT PERSONLIGE ROM':'ВАШЕ ЛИЧНОЕ ПРОСТРАНСТВО',
      'Din plass':'Ваше место',
      'Undervisning · øvelser · utvikling':'Занятия · упражнения · развитие',
      'Personlig undervisning, samlet på ett sted':'Индивидуальное обучение — в одном месте',
      'Mer enn en videosamtale.':'Больше, чем видеозвонок.',
      'Classroom samler timeplan, læringsmateriell, øvelser og undervisning i ett oversiktlig rom.':'Classroom объединяет расписание, учебные материалы, упражнения и занятия в одном удобном пространстве.',
      'ALT PÅ ETT STED':'ВСЁ В ОДНОМ МЕСТЕ',
      'Verktøy for utvikling.':'Инструменты для развития.',
      'De viktigste delene av sangundervisningen — samlet i ditt eget digitale rom.':'Всё самое важное для занятий вокалом — в вашем личном цифровом пространстве.',
      'Kalender og timer':'Календарь и занятия',
      'Hold oversikt over undervisningen':'Следите за расписанием занятий',
      'Materiell og noter':'Материалы и ноты',
      'Få tilgang til dine læringsressurser':'Ваши учебные материалы всегда под рукой',
      'Øvelser og oppgaver':'Упражнения и задания',
      'Jobb videre mellom sangtimene':'Продолжайте практиковаться между занятиями',
      'Digitalt undervisningsrom':'Онлайн-комната для занятий',
      'Møt læreren din på nett':'Встречайтесь с преподавателем онлайн',
      'Gå til din elevkonto':'Перейти в кабинет ученика',
      'Din stemme. Ditt rom.':'Ваш голос. Ваше пространство.',
      'Et digitalt supplement til den personlige undervisningen.':'Цифровое дополнение к индивидуальным занятиям.',
      'ET PERSONLIG ROM FOR LÆRING':'ЛИЧНОЕ ПРОСТРАНСТВО ДЛЯ ОБУЧЕНИЯ',
      'Mer trygghet. Mer':'Больше уверенности. Больше',
      'utvikling.':'развития.',
      'Classroom er laget for å gi deg en rolig og oversiktlig ramme rundt sangundervisningen — både under timen og mellom øktene.':'Classroom создан, чтобы обеспечить спокойную и понятную среду для занятий вокалом — как во время урока, так и между занятиями.',
      'Et trygt sted å øve':'Безопасное место для практики',
      'Prøv, utforsk stemmen og lær i ditt eget tempo. Her skal det være rom for å stille spørsmål, gjøre feil og bli tryggere — med læreren din som støtte.':'Пробуйте, исследуйте свой голос и учитесь в собственном темпе. Здесь можно задавать вопросы, ошибаться и становиться увереннее при поддержке преподавателя.',
      'Personlig oppfølging':'Индивидуальное сопровождение',
      'Alona følger arbeidet ditt og deler øvelser og læringsmateriell som støtter det dere jobber med i sangtimene.':'Алона следит за вашим прогрессом и подбирает упражнения и учебные материалы в соответствии с тем, над чем вы работаете на занятиях.',
      'Alt samlet på ett sted':'Всё собрано в одном месте',
      'Finn timeplan, noter, øvelser og beskjeder i ditt eget Classroom-rom — og ha oversikt over hva du kan jobbe videre med mellom timene.':'Расписание, ноты, упражнения и сообщения — в вашем Classroom. Вы всегда будете видеть, над чем можно работать дальше между уроками.',
      'Classroom utvikles trinnvis. Funksjonene blir tilgjengelige etter hvert som plattformen ferdigstilles.':'Classroom развивается поэтапно. Функции будут становиться доступными по мере готовности платформы.',
      'KLAR FOR NESTE TIME?':'ГОТОВЫ К СЛЕДУЮЩЕМУ ЗАНЯТИЮ?',
      'Alt du trenger —':'Всё необходимое —',
      'på ett sted.':'в одном месте.',
      'Logg inn for å finne timeplanen, øvelsene og materialene dine.':'Войдите, чтобы просмотреть расписание, упражнения и учебные материалы.',
      'Logg inn til Classroom':'Войти в Classroom',
      'ET PERSONLIG ROM FOR UTVIKLING':'ЛИЧНОЕ ПРОСТРАНСТВО ДЛЯ РАЗВИТИЯ',
      '← Tilbake til Classroom':'← Назад в Classroom',
      'MELODY VOICE · ELEVOMRÅDE':'MELODY VOICE · КАБИНЕТ УЧЕНИКА',
      'Velkommen':'Добро пожаловать',
      'tilbake.':'с возвращением.',
      'Gå inn i Classroom og utforsk hvordan ditt personlige læringsrom vil fungere.':'Войдите в Classroom и познакомьтесь с возможностями вашего личного учебного пространства.',
      'DEMO · INGEN REGISTRERING':'ДЕМО · БЕЗ РЕГИСТРАЦИИ',
      'Velkommen inn.':'Добро пожаловать.',
      'Du trenger ikke opprette konto eller oppgi e-post og passord for å utforske Classroom akkurat nå.':'Чтобы ознакомиться с Classroom, создавать аккаунт или вводить электронную почту и пароль не нужно.',
      'Åpne demo-elevkonto':'Открыть демонстрационный кабинет',
      'Se kalender, undervisningsmateriell og elevoversikten.':'Посмотрите календарь, учебные материалы и обзор кабинета ученика.',
      'Gå inn i Classroom':'Перейти в Classroom',
      'Dette er en forhåndsvisning med eksempeldata. Ingen personlig informasjon lagres.':'Это демонстрационная версия с тестовыми данными. Личная информация не сохраняется.',
      'NÅR PLATTFORMEN ER KLAR':'КОГДА ПЛАТФОРМА БУДЕТ ГОТОВА',
      'Personlig innlogging med egen konto blir tilgjengelig når sikker brukerregistrering er satt opp.':'Личный вход в аккаунт станет доступен после настройки безопасной регистрации пользователей.',
      'ET TRYGT ROM FOR UTVIKLING':'БЕЗОПАСНОЕ ПРОСТРАНСТВО ДЛЯ РАЗВИТИЯ',
      'Anna Berg':'Anna Berg',
      'Elevprofil':'Профиль ученика',
      'ARBEIDSOMRÅDE':'РАБОЧАЯ ОБЛАСТЬ',
      'Oversikt':'Обзор',
      'Kalender':'Календарь',
      'Undervisningsrom':'Учебная комната',
      'LÆRINGSMATERIELL':'УЧЕБНЫЕ МАТЕРИАЛЫ',
      'Materiell':'Материалы',
      'Øvelser og noter':'Упражнения и ноты',
      'Meldinger':'Сообщения',
      'Innstillinger':'Настройки',
      'Hjelp og støtte':'Помощь и поддержка',
      'Logg ut':'Выйти',
      'DEMO-KONTO':'ДЕМО-АККАУНТ',
      'Elev':'Ученик',
      'Demo-elevkonto':'Демонстрационный аккаунт ученика',
      'Kontoinnstillinger':'Настройки аккаунта',
      'Personlige innstillinger':'Персональные настройки',
      'DIN PERSONLIGE LÆRINGSOVERSIKT':'ВАШ ЛИЧНЫЙ УЧЕБНЫЙ ПРОГРЕСС',
      'Hei, Anna':'Здравствуйте, Anna',
      'Velkommen tilbake. Her finner du alt du trenger til neste sangtime.':'С возвращением! Здесь собрано всё необходимое к следующему занятию вокалом.',
      'DENNE UKEN':'НА ЭТОЙ НЕДЕЛЕ',
      'DES':'ДЕК',
      'Forhåndsvisning av elevkonto.':'Предварительный просмотр кабинета ученика.',
      'Innhold og tall er eksempeldata og blir erstattet med personlige opplysninger når innlogging og elevdata kobles til.':'Содержание и показатели приведены для примера. После подключения авторизации и ученических аккаунтов они будут заменены личными данными.',
      'GJENNOMFØRTE TIMER':'ПРОЙДЕНО ЗАНЯТИЙ',
      'Du er godt i gang med utviklingen din':'Вы уверенно продвигаетесь вперёд',
      'ØVELSER FULLFØRT':'ВЫПОЛНЕНО УПРАЖНЕНИЙ',
      'Små steg gir stor utvikling':'Маленькие шаги ведут к большому прогрессу',
      'TILGJENGELIG MATERIELL':'ДОСТУПНЫЕ МАТЕРИАЛЫ',
      'Materialer fra Alona':'Материалы от Алоны',
      'Noter, lydfiler og øvelser samlet':'Ноты, аудио и упражнения в одном месте',
      'ØVING DENNE UKEN':'ПРАКТИКА НА ЭТОЙ НЕДЕЛЕ',
      'siden sist uke':'по сравнению с прошлой неделей',
      'En god rytme å bygge videre på':'Хороший ритм, который стоит поддерживать',
      'Min timeplan':'Моё расписание',
      '7.—13. desember':'7–13 декабря',
      'Uke':'Неделя',
      'Måned':'Месяц',
      'MAN':'ПН',
      'TIR':'ВТ',
      'ONS':'СР',
      'TOR':'ЧТ',
      'FRE':'ПТ',
      'Vokaloppvarming':'Распевка',
      'Øvelse':'Упражнение',
      'Pust og støtte':'Дыхание и опора',
      'Sangtime':'Урок вокала',
      'Eksempel':'Пример',
      'Repertoar':'Репертуар',
      'Undervisning':'Занятие',
      'Egentrening':'Самостоятельная практика',
      'DIN UNDERVISNING':'ВАШЕ ОБУЧЕНИЕ',
      'Mitt kurs':'Мой курс',
      'Vokalutvikling':'Развитие вокала',
      'Individuell sangundervisning':'Индивидуальные занятия вокалом',
      'Med Alona Krysan':'С Алоной Крысан',
      'AKTIV':'АКТИВЕН',
      'Gå til undervisningsrommet':'Перейти в учебную комнату',
      'HUSK Å ØVE':'НЕ ЗАБУДЬТЕ ПРАКТИКОВАТЬСЯ',
      'Oppgaver':'Задания',
      'SE ALLE':'ПОСМОТРЕТЬ ВСЁ',
      'DINE RESSURSER':'ВАШИ РЕСУРСЫ',
      'Fortsett å utforske.':'Продолжайте изучать.',
      'Se alt materiell':'Посмотреть все материалы',
      'Pust':'Дыхание',
      '& støtte':'и опора',
      'TEKNIKK':'ТЕХНИКА',
      'LYD + GUIDE':'АУДИО + ИНСТРУКЦИЯ',
      'Finn en rolig og stabil pust i sangen.':'Найдите спокойное и устойчивое дыхание во время пения.',
      'Finn':'Найдите',
      'klangen':'тембр',
      'RESONANS':'РЕЗОНАНС',
      'ØVELSE':'УПРАЖНЕНИЕ',
      'Resonans og klang':'Резонанс и тембр',
      'Utforsk en friere og klarere stemme.':'Откройте более свободное и чистое звучание голоса.',
      'Ditt':'Ваш',
      'repertoar':'репертуар',
      'REPERTOAR':'РЕПЕРТУАР',
      'Noter og repertoar':'Ноты и репертуар',
      'Samlet materiale til sangene du jobber med.':'Все материалы к песням, над которыми вы работаете.',
      'Siste melding':'Последнее сообщение',
      '2 NYE':'2 НОВЫХ',
      'Husk å varme opp stemmen før neste time. Vi sees snart!':'Не забудьте размять голос перед следующим занятием. До скорой встречи!',
      'Eksempelmelding':'Демонстрационное сообщение',
      'EN LITEN PÅMINNELSE':'НЕБОЛЬШОЕ НАПОМИНАНИЕ',
      'Stemmen din utvikler seg, én øvelse om gangen.':'Ваш голос развивается с каждым упражнением.',
      'Ingen treff. Prøv et annet søkeord.':'Ничего не найдено. Попробуйте другой поисковый запрос.',
      'Søk i Classroom':'Поиск в Classroom',
      'Innstillinger.':'Настройки.',
      'DIN KONTO · DINE VALG':'ВАШ АККАУНТ · ВАШИ НАСТРОЙКИ',
      'Tilpass Classroom slik at det passer måten du liker å lære på.':'Настройте Classroom в соответствии с вашим стилем обучения.',
      'Konto og profil':'Аккаунт и профиль',
      'Utseende':'Внешний вид',
      'Varsler':'Уведомления',
      'Språk':'Язык',
      'Personvern':'Конфиденциальность',
      'PERSONLIG INFORMASJON':'ЛИЧНАЯ ИНФОРМАЦИЯ',
      'Se kontoinformasjonen som er knyttet til elevprofilen.':'Просмотрите информацию, связанную с профилем ученика.',
      'FORHÅNDSVISNING':'ПРЕДПРОСМОТР',
      'Visningsnavn':'Отображаемое имя',
      'Kontotype':'Тип аккаунта',
      'Demonstrasjon':'Демонстрационный',
      'E-postadresse':'Адрес электронной почты',
      'Ikke koblet til ennå':'Пока не подключён',
      'Passord':'Пароль',
      'Ikke aktivert':'Не активирован',
      'Redigering av personopplysninger blir tilgjengelig når personlig innlogging er satt opp.':'Редактирование личных данных станет доступно после настройки персонального входа.',
      'VISUELL OPPLEVELSE':'ВИЗУАЛЬНОЕ ОФОРМЛЕНИЕ',
      'Velg hvordan Melody Voice Classroom skal vises på denne enheten.':'Выберите, как Melody Voice Classroom будет отображаться на этом устройстве.',
      'Lyst tema':'Светлая тема',
      'Myke, lyse flater':'Мягкие светлые оттенки',
      'Mørkt tema':'Тёмная тема',
      'Dempet og behagelig':'Сдержанная и комфортная',
      'Valget lagres automatisk i denne nettleseren.':'Выбор автоматически сохраняется в этом браузере.',
      'HOLD DEG OPPDATERT':'БУДЬТЕ В КУРСЕ',
      'Velg hvilke påminnelser du vil ha i den ferdige Classroom-løsningen.':'Выберите, какие напоминания вы хотели бы получать в полной версии Classroom.',
      'Påminnelse før undervisning':'Напоминание перед занятием',
      'En påminnelse før neste sangtime.':'Напоминание перед следующим уроком вокала.',
      'Nye meldinger fra læreren':'Новые сообщения от преподавателя',
      'Få beskjed når læreren sender en melding.':'Получайте уведомление, когда преподаватель отправляет сообщение.',
      'Dette er foreløpig bare lagrede demovalg. E-post og push-varsler er ikke koblet til.':'Пока это только сохранённые демонстрационные настройки. Электронная почта и push-уведомления ещё не подключены.',
      'SPRÅK I CLASSROOM':'ЯЗЫК CLASSROOM',
      'Språkvalg for grensesnittet.':'Язык интерфейса.',
      'Norsk bokmål':'Норвежский букмол',
      'Aktivt demospråk':'Активный язык демоверсии',
      'Flere språk kan legges til når oversettelsene for Classroom er klare.':'Другие языки можно будет добавить после завершения перевода Classroom.',
      'KONTO OG DATA':'АККАУНТ И ДАННЫЕ',
      'En tydelig oversikt over hvordan demoversjonen fungerer.':'Как работает демонстрационная версия.',
      'Dette er en demonstrasjonskonto. Tema og varslingsvalg lagres kun lokalt i nettleseren. Det finnes ennå ingen ekte elevkonto, og ingen personlige data eller innstillinger synkroniseres med en server.':'Это демонстрационный аккаунт. Тема и настройки уведомлений сохраняются только локально в браузере. Настоящего аккаунта ученика пока нет, личные данные и настройки не синхронизируются с сервером.',
      'Velkommen til timen':'Добро пожаловать на занятие',
      'DEMO · IKKE LIVE':'ДЕМО · НЕ В ЭФИРЕ',
      'PRIVAT LEKSJON':'ИНДИВИДУАЛЬНОЕ ЗАНЯТИЕ',
      'VIDEOOMRÅDE':'ВИДЕОЗОНА',
      'ALONA KRYSAN':'АЛОНА КРЫСАН',
      'VOKALPEDAGOG':'ПРЕПОДАВАТЕЛЬ ВОКАЛА',
      'KAMERA ER IKKE TILKOBLET':'КАМЕРА НЕ ПОДКЛЮЧЕНА',
      'DIN PLASS':'ВАШЕ МЕСТО',
      'Videotilkobling kommer i neste utviklingsfase':'Видеосвязь будет добавлена на следующем этапе разработки',
      'Et trygt rom for utvikling.':'Безопасное пространство для развития.',
      'Video, lyd og undervisningsverktøy kobles til når Classroom er ferdig utviklet.':'Видео, звук и учебные инструменты будут подключены после завершения разработки Classroom.',
      'Verktøy for timen.':'Инструменты для занятия.',
      'De viktigste hjelpemidlene — samlet i ett enkelt undervisningsrom.':'Самые важные инструменты — в одной удобной учебной комнате.',
      'Interaktivt piano':'Интерактивное пианино',
      'Spill og øv sammen':'Играйте и практикуйтесь вместе',
      'Felles tavle':'Общая доска',
      'Tegn, skriv og forklar':'Рисуйте, пишите и объясняйте',
      'Noter og øvelser':'Ноты и упражнения',
      'Del materiale til timen':'Материалы для занятия',
      'Chat':'Чат',
      'Små beskjeder underveis':'Короткие сообщения во время занятия',
      'SNART':'СКОРО',
      'ET PRIVAT UTVIKLINGSPROSJEKT':'ЧАСТНЫЙ ПРОЕКТ В РАЗРАБОТКЕ',
      'Åpne meny':'Открыть меню',
      'Hovedmeny':'Главное меню',
      'Mikrofon':'Микрофон',
      'Kamera':'Камера',
      'Del skjerm':'Поделиться экраном',
      'Melody Voice Classroom — ditt personlige rom for sangundervisning.':'Melody Voice Classroom — ваше личное пространство для занятий вокалом.',
      'Et personlig digitalt rom for sangundervisning.':'Личное цифровое пространство для занятий вокалом.',
      'Melody Voice Classroom — privat forhåndsvisning av det digitale undervisningsrommet.':'Melody Voice Classroom — приватный предварительный просмотр цифрового учебного пространства.',
      'Til oversikt':'К обзору','⌘ K':'⌘ K','t':'ч',
      '+ 25 min siden sist uke':'+ 25 мин по сравнению с прошлой неделей',
      '09:00 · Øvelse':'09:00 · Упражнение','11:00 · Eksempel':'11:00 · Пример',
      '16:00 · Øvelse':'16:00 · Упражнение','16:00 · Eksempel':'16:00 · Пример',
      'SE ALLE ↗':'ПОСМОТРЕТЬ ВСЁ ↗','7. desember · 10 min':'7 декабря · 10 мин',
      '9. desember · 15 min':'9 декабря · 15 мин','TEKNIKK · 8 MIN':'ТЕХНИКА · 8 МИН',
      'RESONANS · 6 MIN':'РЕЗОНАНС · 6 МИН','REPERTOAR · PDF':'РЕПЕРТУАР · PDF',
      'Eksempelmelding · 10:24':'Демонстрационное сообщение · 10:24',
      '© MELODY VOICE CLASSROOM':'© MELODY VOICE CLASSROOM',
      'Tilbake til Melody Voice Classroom':'Назад в Melody Voice Classroom',
      'Om Melody Voice Classroom':'О Melody Voice Classroom',
      'Forhåndsvisning av undervisningsrommet':'Предпросмотр учебного пространства',
      'Forhåndsvisning av videorommet':'Предпросмотр видеокомнаты',
      'Alona Krysan, vokalpedagog':'Алона Крысан, преподаватель вокала',
      'Eksempler på samtalekontroller':'Примеры элементов управления звонком',
      'Din læringsstatus':'Ваш учебный прогресс','Eksempel på ukeplan':'Пример расписания на неделю',
      'Innstillingsmeny':'Меню настроек','Velg fargetema':'Выберите цветовую тему',
      'Mørkt tema er aktivert og lagret i denne nettleseren.':'Тёмная тема включена и сохранена в этом браузере.',
      'Lyst tema er aktivert og lagret i denne nettleseren.':'Светлая тема включена и сохранена в этом браузере.',
      'Temaet er endret, men nettleseren tillater ikke lagring av valget.':'Тема изменена, но браузер не позволяет сохранить этот выбор.',
      'AKTIVT':'АКТИВЕН',
      'Velg NO, UA eller RU fra språkmenyen øverst på siden. Språkvalget synkroniseres mellom Classroom-sidene i denne nettleseren.':'Выберите NO, UA или RU в языковом меню в верхней части страницы. Выбор языка синхронизируется между страницами Classroom в этом браузере.',
      'Melody Voice Classroom — et personlig digitalt rom for sangundervisning, øvelser og læringsmateriell.':'Melody Voice Classroom — личное цифровое пространство для занятий вокалом, упражнений и учебных материалов.',
      'PERSONLIG':'ЛИЧНОЕ','SANGUNDERVISNING':'ОБУЧЕНИЕ ВОКАЛУ',
      'PLANLEGGING':'ПЛАНИРОВАНИЕ','EKSEMPELPLAN':'ПРИМЕР РАСПИСАНИЯ','NOTER':'НОТЫ',
      'KOMMUNIKASJON':'ОБЩЕНИЕ','INNSTILLINGER':'НАСТРОЙКИ',
      'UNDERVISNINGSROM':'УЧЕБНАЯ КОМНАТА','ELEV':'УЧЕНИК','DU':'ВЫ','DEMO':'ДЕМО',
      'Tilbake til Classroom':'Назад в Classroom',
      'Min pakke':'Мой пакет занятий',
      'AKTIV':'АКТИВЕН',
      'DIN AKTIVE PAKKE':'ВАШ АКТИВНЫЙ ПАКЕТ',
      'MIN':'МИН',
      'Individuell sangundervisning':'Индивидуальные занятия вокалом',
      'Med Alona Krysan':'С Алоной Крысан',
      'TIMER IGJEN':'УРОКОВ ОСТАЛОСЬ',
      'av 4 timer':'из 4 уроков',
      'PAKKEFREMGANG':'ПРОГРЕСС ПАКЕТА',
      '2 av 4 gjennomført':'2 из 4 проведено',
      'BRUKT':'ПРОВЕДЕНО',
      'IGJEN':'ОСТАЛОСЬ',
      'Alle pakker inneholder 4 timer. Velg mellom 30, 45 eller 60 minutter per time.':'Каждый пакет включает 4 занятия. Продолжительность одного занятия — 30, 45 или 60 минут.',
      '2 av 4 timer gjennomført':'Проведено 2 из 4 уроков',
      'To timer gjennomført, to timer gjenstår':'Два урока проведено, два осталось',
      "Læreroversikt | Melody Voice Classroom":"Панель преподавателя | Melody Voice Classroom",
      "FOR LÆRERE":"ДЛЯ ПРЕПОДАВАТЕЛЕЙ",
      "Lærerkonto":"Аккаунт преподавателя",
      "Elever":"Ученики",
      "Undervisningspakker":"Пакеты занятий",
      "UNDERVISNING":"ОБУЧЕНИЕ",
      "Abonnement":"Подписка",
      "TEACHER":"ПРЕПОДАВАТЕЛЬ",
      "TEACHER STUDIO":"КАБИНЕТ ПРЕПОДАВАТЕЛЯ",
      "DEMO-LÆRER":"ДЕМО ПРЕПОДАВАТЕЛЯ",
      "Vokalpedagog":"Преподаватель вокала",
      "MANDAG · LÆREROVERSIKT":"ПОНЕДЕЛЬНИК · ОБЗОР ПРЕПОДАВАТЕЛЯ",
      "God morgen, Alona":"Доброе утро, Алона",
      "Her har du oversikten over elevene dine, dagens timer og det som trenger oppmerksomhet.":"Здесь собрана информация о ваших учениках, сегодняшних занятиях и делах, требующих внимания.",
      "Din undervisningsuke":"Ваша учебная неделя",
      "Forhåndsvisning av lærerområdet.":"Предварительный просмотр кабинета преподавателя.",
      "Elever, timer og beløp er eksempeldata. I den ferdige plattformen får hver lærer sin egen konto og sine egne elevdata.":"Ученики, занятия и суммы приведены для примера. В готовой платформе у каждого преподавателя будет собственный аккаунт и данные его учеников.",
      "AKTIVE ELEVER":"АКТИВНЫЕ УЧЕНИКИ",
      "Elever med aktiv undervisning":"Ученики с активными занятиями",
      "Din nåværende elevoversikt":"Текущий список ваших учеников",
      "TIMER DENNE UKEN":"ЗАНЯТИЙ НА ЭТОЙ НЕДЕЛЕ",
      "6 timer gjenstår denne uken":"Ещё 6 занятий на этой неделе",
      "Planlagte individuelle timer":"Запланированные индивидуальные занятия",
      "AKTIVE PAKKER":"АКТИВНЫЕ ПАКЕТЫ",
      "4 elever nærmer seg siste time":"У 4 учеников скоро закончатся занятия",
      "Pakker med gjenstående timer":"Пакеты с оставшимися занятиями",
      "PAKKER SOLGT DENNE MÅNEDEN":"ПРОДАНО ПАКЕТОВ В ЭТОМ МЕСЯЦЕ",
      "Basert på eksempeldata":"На основе демонстрационных данных",
      "Oversikt over nye elevpakker":"Обзор новых пакетов учеников",
      "MANDAG · 7. DESEMBER":"ПОНЕДЕЛЬНИК · 7 ДЕКАБРЯ",
      "Dagens undervisning":"Занятия сегодня",
      "UKEOVERSIKT ↗":"ОБЗОР НЕДЕЛИ ↗",
      "60 MIN · ONLINE":"60 МИН · ОНЛАЙН",
      "Vokalteknikk · Nybegynner":"Вокальная техника · Начальный уровень",
      "ÅPNE TIME":"ОТКРЫТЬ ЗАНЯТИЕ",
      "45 MIN · ØVINGSHOTELLET":"45 МИН · ØVINGSHOTELLET",
      "Repertoar · Viderekommen":"Репертуар · Продвинутый уровень",
      "30 MIN · ONLINE":"30 МИН · ОНЛАЙН",
      "Pust og støtte · Oppfølging":"Дыхание и опора · Контроль прогресса",
      "Neste ledige tidspunkt: onsdag kl. 10:00":"Следующее свободное время: среда, 10:00",
      "Se elevoversikt ↗":"ПОСМОТРЕТЬ УЧЕНИКОВ ↗",
      "FØLG OPP":"ТРЕБУЮТ ВНИМАНИЯ",
      "Trenger din oppmerksomhet":"Требуют вашего внимания",
      "1 time igjen i pakken":"Осталось 1 занятие в пакете",
      "Venter på ny time":"Ожидает нового занятия",
      "Ny melding fra elev":"Новое сообщение от ученика",
      "Pakke må fornyes snart":"Скоро нужно продлить пакет",
      "PLANLAGT":"ЗАПЛАНИРОВАНО",
      "Teacher plan":"План преподавателя",
      "/ måned":"/ месяц",
      "Et eget digitalt arbeidsområde for din undervisning og dine elever.":"Отдельное цифровое пространство для ваших занятий и работы с учениками.",
      "✓ Elevoversikt":"✓ Список учеников",
      "✓ Kalender og pakker":"✓ Календарь и пакеты",
      "✓ Materiell og meldinger":"✓ Материалы и сообщения",
      "Foreslått pris · ikke aktivt abonnement":"Предлагаемая цена · подписка пока не активна",
      "OVERSIKT OVER ELEVENE DINE":"ВАШИ УЧЕНИКИ",
      "Følg undervisningen og se hvor mye elevene har igjen av pakkene sine.":"Управляйте занятиями и просматривайте остаток уроков в пакетах учеников.",
      "+ Legg til elev":"+ Добавить ученика",
      "PAKKE":"ПАКЕТ",
      "GJENSTÅENDE":"ОСТАЛОСЬ",
      "NESTE TIME":"СЛЕДУЮЩЕЕ ЗАНЯТИЕ",
      "STATUS":"СТАТУС",
      "4 × 60 min":"4 × 60 мин",
      "7. des. · 09:00":"7 дек. · 09:00",
      "4 × 45 min":"4 × 45 мин",
      "7. des. · 11:00":"7 дек. · 11:00",
      "4 × 30 min":"4 × 30 мин",
      "7. des. · 14:30":"7 дек. · 14:30",
      "Ikke planlagt":"Не запланировано",
      "Viser 4 av 18 elever · demo":"Показано 4 из 18 учеников · демо",
      "Se alle undervisningspakker ↗":"ПОСМОТРЕТЬ ВСЕ ПАКЕТЫ ↗",
      "PAKKER OG TIMER":"ПАКЕТЫ И ЗАНЯТИЯ",
      "Pakkeoversikt":"Обзор пакетов",
      "SE ELEVER ↗":"ПОСМОТРЕТЬ УЧЕНИКОВ ↗",
      "4 × 30 minutter":"4 × 30 минут",
      "3 aktive elevpakker":"3 активных пакета учеников",
      "4 × 45 minutter":"4 × 45 минут",
      "5 aktive elevpakker":"5 активных пакетов учеников",
      "4 × 60 minutter":"4 × 60 минут",
      "6 aktive elevpakker":"6 активных пакетов учеников",
      "Pakkeoversikten viser aktive pakker i eksempeldataene.":"Обзор пакетов показывает активные пакеты в демонстрационных данных.",
      "RESSURSER":"РЕСУРСЫ",
      "Sist brukt materiell":"Последние использованные материалы",
      "Øvelse · Lyd + guide":"Упражнение · Аудио + инструкция",
      "I DAG":"СЕГОДНЯ",
      "Øvelse · 6 min":"Упражнение · 6 мин",
      "I GÅR":"ВЧЕРА",
      "Dokument · PDF":"Документ · PDF",
      "Åpne materiellbiblioteket ↗":"ОТКРЫТЬ БИБЛИОТЕКУ МАТЕРИАЛОВ ↗",
      "Nylige meldinger":"Последние сообщения",
      "3 NYE":"3 НОВЫХ",
      "Hei Alona! Kan vi flytte neste time til torsdag?":"Привет, Алона! Можно перенести следующее занятие на четверг?",
      "Jeg har fullført øvelsene du sendte. Takk!":"Я выполнил упражнения, которые ты прислала. Спасибо!",
      "Har du mulighet til å sende notene en gang til?":"Можешь прислать ноты ещё раз?",
      "LÆREROMRÅDE":"КАБИНЕТ ПРЕПОДАВАТЕЛЯ",
      "Din undervisning. Ditt digitale arbeidsrom.":"Ваше обучение. Ваше цифровое рабочее пространство.",
      "Profil, språk og utseende kan tilpasses i kontoinnstillingene.":"Профиль, язык и внешний вид можно настроить в параметрах аккаунта.",
      "DEMO · ELEVADMINISTRASJON":"ДЕМО · УПРАВЛЕНИЕ УЧЕНИКАМИ",
      "Legg til en elev":"Добавить ученика",
      "Opprett en eksempelrad i denne demonstrasjonen. Informasjonen lagres ikke på en server.":"Добавьте тестовую запись в этот демонстрационный список. Информация не сохраняется на сервере.",
      "Elevens navn":"Имя ученика",
      "Undervisningspakke":"Пакет занятий",
      "Legg til i elevlisten":"Добавить в список учеников",
      "Lærerens oversikt":"Обзор преподавателя",
      "Lukk":"Закрыть",
      "Søk etter elev eller time":"Поиск ученика или занятия",
      "Fornavn Etternavn":"Имя Фамилия",
      "elev@email.no":"ученик@email.no",
      "Eleven er lagt til i demo-listen.":"Ученик добавлен в демонстрационный список.",
      "DEMONSTRASJON":"ДЕМОНСТРАЦИЯ",
      "Læreroversikt | Melody Voice Classroom":"Панель преподавателя | Melody Voice Classroom",
      "MELODY VOICE · CLASSROOM":"MELODY VOICE · CLASSROOM",
      "Jeg er elev":"Я ученик",
      "Se dine timer, pakker og læringsmateriell.":"Просматривайте свои занятия, пакеты и учебные материалы.",
      "Jeg er lærer":"Я преподаватель",
      "Administrer elever, timeplan og undervisningspakker.":"Управляйте учениками, расписанием и пакетами занятий.",
      "Se abonnementsplan":"Посмотреть план подписки",
      "Profil, språk og utseende samles her når lærerinnstillingene er klare.":"Настройки профиля, языка и внешнего вида появятся здесь, когда кабинет преподавателя будет готов.",
      "ELEV":"УЧЕНИК",
      "DEMO":"ДЕМО",
      "Melody Voice Classroom — lærerens arbeidsområde for elever, undervisning og læringsmateriell.":"Melody Voice Classroom — рабочее пространство преподавателя для учеников, занятий и учебных материалов.",
      "Melody Voice Classroom":"Melody Voice Classroom",
      "· Elever og timer er kun eksempeldata. Ingen personlig informasjon lagres.":"· Ученики и занятия приведены только в качестве примера. Личные данные не сохраняются.",
      "TEACHER STUDIO · DEMONSTRASJON":"КАБИНЕТ ПРЕПОДАВАТЕЛЯ · ДЕМО",
      "Vokalpedagog":"Преподаватель вокала",

      "TEACHER STUDIO":"КАБИНЕТ ПРЕПОДАВАТЕЛЯ",
      "CALENDAR":"КАЛЕНДАРЬ",
      "FULL KALENDER":"ПОЛНЫЙ КАЛЕНДАРЬ",
      "Timeplan for undervisningen":"Расписание занятий",
      "Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.":"Здесь отображаются все запланированные занятия: ученик, дата, время и продолжительность.",
      "Tilbake til oversikten":"Назад к обзору",
      "DEMO-LÆRER":"ДЕМО-ПРЕПОДАВАТЕЛЬ",
      "Demo — eksempeldata":"Демо — тестовые данные",
      "Elever og timer er kun eksempeldata. Ingen personlig informasjon lagres.":"Ученики и занятия приведены только в качестве примера. Личные данные не сохраняются.",
      "Legg til time":"Добавить занятие",
      "I dag":"Сегодня","Måned":"Месяц","Uke":"Неделя","Dag":"День",
      "Kommende timer":"Ближайшие занятия",
      "KOMMENDE UNDERVISNING":"БЛИЖАЙШИЕ ЗАНЯТИЯ",
      "Mandag":"Понедельник","Tirsdag":"Вторник","Onsdag":"Среда","Torsdag":"Четверг",
      "Fredag":"Пятница","Lørdag":"Суббота","Søndag":"Воскресенье",
      "Ingen timer denne dagen.":"На этот день занятий нет.",
      "Legg til online-time":"Добавить онлайн-занятие",
      "Velg elev og tidspunkt for den nye undervisningstimen.":"Выберите ученика и время нового занятия.",
      "Elev":"Ученик","Velg elev":"Выберите ученика","Velg hvem timen er for":"Выберите ученика для занятия",
      "Varighet":"Продолжительность","Dato":"Дата","Starttid":"Время начала",
      "Avbryt":"Отмена","Lagre time":"Сохранить занятие",
      "Velg dato":"Выберите дату","Nullstill":"Очистить",
      "Fyll ut alle feltene.":"Заполните все поля.",
      "Dette tidspunktet overlapper med en annen time. Velg et annet tidspunkt.":"Это время пересекается с другим занятием. Выберите другое время.",
      "Forrige måned":"Предыдущий месяц","Neste måned":"Следующий месяц",
      "TEACHER STUDIO · ONLINE":"КАБИНЕТ ПРЕПОДАВАТЕЛЯ · ОНЛАЙН",
      "Vokalteknikk":"Вокальная техника","Repertoar":"Репертуар","Pust og støtte":"Дыхание и опора",
      "DEMO":"ДЕМО","min":"мин",
      "FULL KALENDER":"ПОЛНЫЙ КАЛЕНДАРЬ",
      "Timeplan for undervisningen":"Расписание занятий",
      "Her ser du alle planlagte timer med elev, dato, klokkeslett og varighet.":"Здесь отображаются все запланированные занятия: ученик, дата, время и длительность.",
      "Måned":"Месяц", "Uke":"Неделя", "Dag":"День", "I dag":"Сегодня",
      "Forrige":"Назад", "Neste":"Далее", "Ingen timer denne dagen.":"На этот день занятий нет.",
      "Kommende timer":"Ближайшие занятия", "Dato og tid":"Дата и время", "Varighet":"Длительность",
      "Undervisningssted":"Место проведения", "Demo — eksempeldata":"Демо — тестовые данные",
      "Tilbake til oversikten":"Назад к обзору", "Mandag":"Понедельник", "Tirsdag":"Вторник",
      "Onsdag":"Среда", "Torsdag":"Четверг", "Fredag":"Пятница", "Lørdag":"Суббота", "Søndag":"Воскресенье",
      "Online":"Онлайн", "Vokalteknikk":"Вокальная техника",
      "Repertoar":"Репертуар", "Pust og støtte":"Дыхание и опора",
    }
  };

  let currentLanguage = 'no';
  const originalTitle = document.title;
  const textOriginals = new WeakMap();
  const attributeOriginals = new WeakMap();

  function readLanguage() {
    try {
      const saved = localStorage.getItem(LANGUAGE_KEY);
      return Object.prototype.hasOwnProperty.call(LANGUAGE_CODES, saved) ? saved : 'no';
    } catch {
      return 'no';
    }
  }

  function saveLanguage(language) {
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      // Language switching still works for the current page if storage is blocked.
    }
  }

  function translateText(source, language = currentLanguage) {
    const dictionary = dictionaries[language] || dictionaries.no;
    return dictionary[source] || source;
  }

  window.classroomTranslateText = (source) => translateText(source);
  window.classroomCurrentLanguage = () => currentLanguage;
  window.classroomRefreshTranslations = () => { translatePageText(currentLanguage); translateAttributes(currentLanguage); translateDynamicLabels(currentLanguage); };

  function translatePageText(language) {
    const walker = document.createTreeWalker(
      document.body,
      4, // NodeFilter.SHOW_TEXT
      {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || parent.closest('script,style,noscript,svg')) return 2;
          return node.nodeValue.trim() ? 1 : 2;
        }
      }
    );

    let node;
    while ((node = walker.nextNode())) {
      if (!textOriginals.has(node)) textOriginals.set(node, node.nodeValue);
      const original = textOriginals.get(node);
      const trimmed = original.trim();
      const translated = translateText(trimmed, language);
      const leading = original.match(/^\\s*/)?.[0] || '';
      const trailing = original.match(/\\s*$/)?.[0] || '';
      node.nodeValue = leading + translated + trailing;
    }
  }

  function translateAttributes(language) {
    const attributes = ['placeholder', 'aria-label', 'title', 'alt'];
    document.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach(element => {
      let saved = attributeOriginals.get(element);
      if (!saved) {
        saved = {};
        attributes.forEach(attribute => {
          if (element.hasAttribute(attribute)) saved[attribute] = element.getAttribute(attribute);
        });
        attributeOriginals.set(element, saved);
      }
      attributes.forEach(attribute => {
        if (Object.prototype.hasOwnProperty.call(saved, attribute)) {
          element.setAttribute(attribute, translateText(saved[attribute], language));
        }
      });
    });
  }

  function updateLanguageControl(language) {
    document.querySelectorAll('.language-trigger').forEach(trigger => {
      trigger.innerHTML = LANGUAGE_CODES[language] +
        ' <span class="language-chevron" aria-hidden="true"></span>';
      trigger.setAttribute('aria-label', translateText('Velg språk', language));
      trigger.setAttribute('aria-expanded', 'false');
    });

    document.querySelectorAll('.language-menu [data-lang]').forEach(button => {
      button.setAttribute('aria-current', String(button.dataset.lang === language));
    });

    const activeLanguageName = document.getElementById('activeLanguageName');
    const activeLanguageNote = document.getElementById('activeLanguageNote');
    const activeLanguageTag = document.getElementById('activeLanguageTag');
    if (activeLanguageName) {
      activeLanguageName.textContent = ({ no: 'Norsk bokmål', uk: 'Українська', ru: 'Русский' })[language];
    }
    if (activeLanguageNote) activeLanguageNote.textContent = translateText('Aktivt demospråk', language);
    if (activeLanguageTag) activeLanguageTag.textContent = translateText('AKTIVT', language);
  }

  function translateDynamicLabels(language) {
    const emptySearch = document.getElementById('searchEmpty');
    if (emptySearch) emptySearch.textContent = translateText('Ingen treff. Prøv et annet søkeord.', language);

    const themeStatus = document.getElementById('themeStatus');
    if (themeStatus) {
      const themeMessage = document.documentElement.dataset.theme === 'dark'
        ? 'Mørkt tema er aktivert og lagret i denne nettleseren.'
        : 'Lyst tema er aktivert og lagret i denne nettleseren.';
      themeStatus.textContent = translateText(themeMessage, language);
    }
  }

  function closeLanguageMenus() {
    document.querySelectorAll('.language-menu').forEach(menu => { menu.hidden = true; });
    document.querySelectorAll('.language-trigger').forEach(trigger => {
      trigger.setAttribute('aria-expanded', 'false');
    });
  }

  function applyLanguage(requestedLanguage, persist = true) {
    const language = Object.prototype.hasOwnProperty.call(LANGUAGE_CODES, requestedLanguage)
      ? requestedLanguage
      : 'no';

    currentLanguage = language;
    document.documentElement.lang = language;
    document.title = translateText(originalTitle, language);

    const description = document.querySelector('meta[name="description"]');
    if (description) {
      if (!description.dataset.originalContent) description.dataset.originalContent = description.content;
      description.content = translateText(description.dataset.originalContent, language);
    }

    translatePageText(language);
    translateAttributes(language);
    updateLanguageControl(language);
    translateDynamicLabels(language);
    window.classroomRenderCalendar?.();

    if (persist) saveLanguage(language);
  }

  // One delegated handler is reliable even when the button contents are replaced.
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const languageOption = target.closest('.language-menu [data-lang]');
    if (languageOption) {
      event.preventDefault();
      applyLanguage(languageOption.dataset.lang);
      closeLanguageMenus();
      return;
    }

    const trigger = target.closest('.language-trigger');
    if (trigger) {
      event.preventDefault();
      const menu = trigger.parentElement?.querySelector('.language-menu');
      if (!menu) return;
      const willOpen = menu.hidden;
      closeLanguageMenus();
      menu.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', String(willOpen));
      return;
    }

    if (!target.closest('.languages')) closeLanguageMenus();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeLanguageMenus();
  });

  window.addEventListener('storage', event => {
    if (event.key === LANGUAGE_KEY) applyLanguage(event.newValue || 'no', false);
  });

  applyLanguage(readLanguage(), false);

  // Translate calendar rows and other content inserted after the initial page load.
  const translationObserver = new MutationObserver(records => {
    if (!currentLanguage || currentLanguage === 'no') return;
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim()) {
          const source = node.nodeValue.trim();
          const leading = node.nodeValue.match(/^\\s*/)?.[0] || '';
          const trailing = node.nodeValue.match(/\\s*$/)?.[0] || '';
          node.nodeValue = leading + translateText(source, currentLanguage) + trailing;
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
          let child;
          while ((child = walker.nextNode())) {
            const source = child.nodeValue.trim();
            if (source) {
              const leading = child.nodeValue.match(/^\\s*/)?.[0] || '';
              const trailing = child.nodeValue.match(/\\s*$/)?.[0] || '';
              child.nodeValue = leading + translateText(source, currentLanguage) + trailing;
            }
          }
        }
      }
    }
  });
  translationObserver.observe(document.body, { childList: true, subtree: true });
})();