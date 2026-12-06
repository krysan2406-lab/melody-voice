(() => {
  const LANGUAGE_KEY = 'melodyVoiceLanguage';
  const LANGUAGE_CODES = { no: 'NO', uk: 'UA', ru: 'RU' };

  const dictionaries = {
    no: {},
    uk: {
      'Melody Voice Classroom | Et rom for å finne tonen':'Melody Voice Classroom | Простір, щоб знайти свій голос',
      'Elevoversikt | Melody Voice Classroom':'Огляд учня | Melody Voice Classroom',
      'Undervisningsrom | Melody Voice Classroom':'Навчальна кімната | Melody Voice Classroom',
      'Logg inn | Melody Voice Classroom':'Вхід | Melody Voice Classroom',
      'Innstillinger | Melody Voice Classroom':'Налаштування | Melody Voice Classroom',
      'Hopp til hovedinnhold':'Перейти до основного вмісту',
      'Hopp til innhold':'Перейти до вмісту',
      'Velg språk':'Обрати мову',
      'PERSONLIG SANGUNDERVISNING':'ІНДИВІДУАЛЬНЕ НАВЧАННЯ ВОКАЛУ',
      'PRIVAT FORHÅNDSVISNING':'ПРИВАТНИЙ ПЕРЕГЛЯД',
      'LOGG INN':'УВІЙТИ',
      'MELODY VOICE · ONLINE STUDIO':'MELODY VOICE · ОНЛАЙН-СТУДІЯ',
      'Et rom for å':'Простір, щоб',
      'finne tonen.':'знайти свій голос.',
      'Et rolig, personlig rom for sangundervisning — der du og stemmen din får plass.':'Спокійний особистий простір для занять вокалом, де є місце вам і вашому голосу.',
      'DITT PERSONLIGE UNDERVISNINGSROM':'ВАШ ОСОБИСТИЙ НАВЧАЛЬНИЙ ПРОСТІР',
      'Velkommen til Classroom':'Ласкаво просимо до Classroom',
      'DIGITALT LÆRINGSROM':'ЦИФРОВИЙ НАВЧАЛЬНИЙ ПРОСТІР',
      'MELODY VOICE CLASSROOM':'MELODY VOICE CLASSROOM',
      'ET TRYGT ROM FOR UTVIKLING':'БЕЗПЕЧНИЙ ПРОСТІР ДЛЯ РОЗВИТКУ',
      'Alona Krysan':'Алона Крисан',
      'Din sanglærer':'Ваша викладачка вокалу',
      'DITT PERSONLIGE ROM':'ВАШ ОСОБИСТИЙ ПРОСТІР',
      'Din plass':'Ваш простір',
      'Undervisning · øvelser · utvikling':'Заняття · вправи · розвиток',
      'Personlig undervisning, samlet på ett sted':'Індивідуальне навчання — в одному місці',
      'Mer enn en videosamtale.':'Більше, ніж відеодзвінок.',
      'Classroom samler timeplan, læringsmateriell, øvelser og undervisning i ett oversiktlig rom.':'Classroom об’єднує розклад, навчальні матеріали, вправи та заняття в одному зручному просторі.',
      'ALT PÅ ETT STED':'УСЕ В ОДНОМУ МІСЦІ',
      'Verktøy for utvikling.':'Інструменти для розвитку.',
      'De viktigste delene av sangundervisningen — samlet i ditt eget digitale rom.':'Усе найважливіше для занять вокалом — у вашому особистому цифровому просторі.',
      'Kalender og timer':'Календар і заняття',
      'Hold oversikt over undervisningen':'Слідкуйте за розкладом занять',
      'Materiell og noter':'Матеріали й ноти',
      'Få tilgang til dine læringsressurser':'Ваші навчальні матеріали завжди під рукою',
      'Øvelser og oppgaver':'Вправи та завдання',
      'Jobb videre mellom sangtimene':'Продовжуйте практикуватися між заняттями',
      'Digitalt undervisningsrom':'Онлайн-кімната для занять',
      'Møt læreren din på nett':'Зустрічайтеся з викладачкою онлайн',
      'Gå til din elevkonto':'Перейти до кабінету учня',
      'Din stemme. Ditt rom.':'Ваш голос. Ваш простір.',
      'Et digitalt supplement til den personlige undervisningen.':'Цифрове доповнення до індивідуальних занять.',
      'ET PERSONLIG ROM FOR LÆRING':'ОСОБИСТИЙ ПРОСТІР ДЛЯ НАВЧАННЯ',
      'Mer trygghet. Mer':'Більше впевненості. Більше',
      'utvikling.':'розвитку.',
      'Classroom er laget for å gi deg en rolig og oversiktlig ramme rundt sangundervisningen — både under timen og mellom øktene.':'Classroom створено, щоб забезпечити спокійне й зрозуміле середовище для занять вокалом — як під час уроку, так і між заняттями.',
      'Et trygt sted å øve':'Безпечний простір для практики',
      'Prøv, utforsk stemmen og lær i ditt eget tempo. Her skal det være rom for å stille spørsmål, gjøre feil og bli tryggere — med læreren din som støtte.':'Пробуйте, досліджуйте свій голос і навчайтеся у власному темпі. Тут можна ставити запитання, помилятися й ставати впевненішими за підтримки викладачки.',
      'Personlig oppfølging':'Індивідуальний супровід',
      'Alona følger arbeidet ditt og deler øvelser og læringsmateriell som støtter det dere jobber med i sangtimene.':'Алона стежить за вашим прогресом і ділиться вправами та навчальними матеріалами відповідно до того, над чим ви працюєте на заняттях.',
      'Alt samlet på ett sted':'Усе в одному місці',
      'Finn timeplan, noter, øvelser og beskjeder i ditt eget Classroom-rom — og ha oversikt over hva du kan jobbe videre med mellom timene.':'Розклад, ноти, вправи й повідомлення — у вашому Classroom. Ви завжди бачитимете, над чим можна працювати далі між уроками.',
      'Classroom utvikles trinnvis. Funksjonene blir tilgjengelige etter hvert som plattformen ferdigstilles.':'Classroom розвивається поетапно. Функції ставатимуть доступними в міру завершення платформи.',
      'KLAR FOR NESTE TIME?':'ГОТОВІ ДО НАСТУПНОГО ЗАНЯТТЯ?',
      'Alt du trenger —':'Усе необхідне —',
      'på ett sted.':'в одному місці.',
      'Logg inn for å finne timeplanen, øvelsene og materialene dine.':'Увійдіть, щоб переглянути розклад, вправи та навчальні матеріали.',
      'Logg inn til Classroom':'Увійти до Classroom',
      'ET PERSONLIG ROM FOR UTVIKLING':'ОСОБИСТИЙ ПРОСТІР ДЛЯ РОЗВИТКУ',
      '← Tilbake til Classroom':'← Назад до Classroom',
      'MELODY VOICE · ELEVOMRÅDE':'MELODY VOICE · КАБІНЕТ УЧНЯ',
      'Velkommen':'Ласкаво просимо',
      'tilbake.':'з поверненням.',
      'Gå inn i Classroom og utforsk hvordan ditt personlige læringsrom vil fungere.':'Увійдіть до Classroom і перегляньте можливості вашого особистого навчального простору.',
      'DEMO · INGEN REGISTRERING':'ДЕМО · БЕЗ РЕЄСТРАЦІЇ',
      'Velkommen inn.':'Заходьте.',
      'Du trenger ikke opprette konto eller oppgi e-post og passord for å utforske Classroom akkurat nå.':'Щоб ознайомитися з Classroom, створювати обліковий запис або вводити електронну пошту й пароль не потрібно.',
      'Åpne demo-elevkonto':'Відкрити демонстраційний кабінет',
      'Se kalender, undervisningsmateriell og elevoversikten.':'Перегляньте календар, навчальні матеріали та огляд кабінету учня.',
      'Gå inn i Classroom':'Перейти до Classroom',
      'Dette er en forhåndsvisning med eksempeldata. Ingen personlig informasjon lagres.':'Це демонстраційна версія з тестовими даними. Особиста інформація не зберігається.',
      'NÅR PLATTFORMEN ER KLAR':'КОЛИ ПЛАТФОРМА БУДЕ ГОТОВА',
      'Personlig innlogging med egen konto blir tilgjengelig når sikker brukerregistrering er satt opp.':'Особистий вхід до облікового запису стане доступним після налаштування безпечної реєстрації користувачів.',
      'ET TRYGT ROM FOR UTVIKLING':'БЕЗПЕЧНИЙ ПРОСТІР ДЛЯ РОЗВИТКУ',
      'Anna Berg':'Anna Berg',
      'Elevprofil':'Профіль учня',
      'ARBEIDSOMRÅDE':'РОБОЧИЙ ПРОСТІР',
      'Oversikt':'Огляд',
      'Kalender':'Календар',
      'Undervisningsrom':'Навчальна кімната',
      'LÆRINGSMATERIELL':'НАВЧАЛЬНІ МАТЕРІАЛИ',
      'Materiell':'Матеріали',
      'Øvelser og noter':'Вправи й ноти',
      'Meldinger':'Повідомлення',
      'Innstillinger':'Налаштування',
      'Hjelp og støtte':'Допомога та підтримка',
      'Logg ut':'Вийти',
      'DEMO-KONTO':'ДЕМОКАБІНЕТ',
      'Elev':'Учень',
      'Demo-elevkonto':'Демонстраційний кабінет учня',
      'Kontoinnstillinger':'Налаштування облікового запису',
      'Personlige innstillinger':'Персональні налаштування',
      'DIN PERSONLIGE LÆRINGSOVERSIKT':'ВАШ ОСОБИСТИЙ НАВЧАЛЬНИЙ ПРОГРЕС',
      'Hei, Anna':'Вітаємо, Anna',
      'Velkommen tilbake. Her finner du alt du trenger til neste sangtime.':'З поверненням! Тут зібрано все необхідне до наступного заняття з вокалу.',
      'DENNE UKEN':'ЦЬОГО ТИЖНЯ',
      'DES':'ГРУ',
      'Forhåndsvisning av elevkonto.':'Попередній перегляд кабінету учня.',
      'Innhold og tall er eksempeldata og blir erstattet med personlige opplysninger når innlogging og elevdata kobles til.':'Вміст і показники наведено для прикладу. Їх буде замінено персональними даними після підключення авторизації та облікових записів учнів.',
      'GJENNOMFØRTE TIMER':'ПРОЙДЕНО ЗАНЯТЬ',
      'Du er godt i gang med utviklingen din':'Ви впевнено просуваєтеся вперед',
      'ØVELSER FULLFØRT':'ВИКОНАНО ВПРАВ',
      'Små steg gir stor utvikling':'Маленькі кроки ведуть до великого прогресу',
      'TILGJENGELIG MATERIELL':'ДОСТУПНІ МАТЕРІАЛИ',
      'Materialer fra Alona':'Матеріали від Алони',
      'Noter, lydfiler og øvelser samlet':'Ноти, аудіо та вправи в одному місці',
      'ØVING DENNE UKEN':'ПРАКТИКА ЦЬОГО ТИЖНЯ',
      'siden sist uke':'порівняно з минулим тижнем',
      'En god rytme å bygge videre på':'Гарний ритм, який варто підтримувати',
      'Min timeplan':'Мій розклад',
      '7.—13. desember':'7–13 грудня',
      'Uke':'Тиждень',
      'Måned':'Місяць',
      'MAN':'ПН',
      'TIR':'ВТ',
      'ONS':'СР',
      'TOR':'ЧТ',
      'FRE':'ПТ',
      'Vokaloppvarming':'Розспівка',
      'Øvelse':'Вправа',
      'Pust og støtte':'Дихання й опора',
      'Sangtime':'Урок вокалу',
      'Eksempel':'Приклад',
      'Repertoar':'Репертуар',
      'Undervisning':'Заняття',
      'Egentrening':'Самостійна практика',
      'DIN UNDERVISNING':'ВАШЕ НАВЧАННЯ',
      'Mitt kurs':'Мій курс',
      'Vokalutvikling':'Розвиток вокалу',
      'Individuell sangundervisning':'Індивідуальні заняття з вокалу',
      'Med Alona Krysan':'З Алонаю Крисан',
      'AKTIV':'АКТИВНИЙ',
      'Gå til undervisningsrommet':'Перейти до навчальної кімнати',
      'HUSK Å ØVE':'НЕ ЗАБУДЬТЕ ПРАКТИКУВАТИСЯ',
      'Oppgaver':'Завдання',
      'SE ALLE':'ПЕРЕГЛЯНУТИ ВСЕ',
      'DINE RESSURSER':'ВАШІ РЕСУРСИ',
      'Fortsett å utforske.':'Продовжуйте досліджувати.',
      'Se alt materiell':'Переглянути всі матеріали',
      'Pust':'Дихання',
      '& støtte':'й опора',
      'TEKNIKK':'ТЕХНІКА',
      'LYD + GUIDE':'АУДІО + ІНСТРУКЦІЯ',
      'Finn en rolig og stabil pust i sangen.':'Знайдіть спокійне й стабільне дихання під час співу.',
      'Finn':'Знайдіть',
      'klangen':'тембр',
      'RESONANS':'РЕЗОНАНС',
      'ØVELSE':'ВПРАВА',
      'Resonans og klang':'Резонанс і тембр',
      'Utforsk en friere og klarere stemme.':'Відкрийте вільніше й чистіше звучання голосу.',
      'Ditt':'Ваш',
      'repertoar':'репертуар',
      'REPERTOAR':'РЕПЕРТУАР',
      'Noter og repertoar':'Ноти й репертуар',
      'Samlet materiale til sangene du jobber med.':'Усі матеріали до пісень, над якими ви працюєте.',
      'Siste melding':'Останнє повідомлення',
      '2 NYE':'2 НОВІ',
      'Husk å varme opp stemmen før neste time. Vi sees snart!':'Не забудьте розігріти голос перед наступним заняттям. До зустрічі!',
      'Eksempelmelding':'Демонстраційне повідомлення',
      'EN LITEN PÅMINNELSE':'НЕВЕЛИКЕ НАГАДУВАННЯ',
      'Stemmen din utvikler seg, én øvelse om gangen.':'Ваш голос розвивається з кожною вправою.',
      'Ingen treff. Prøv et annet søkeord.':'Нічого не знайдено. Спробуйте інший пошуковий запит.',
      'Søk i Classroom':'Пошук у Classroom',
      'Innstillinger.':'Налаштування.',
      'DIN KONTO · DINE VALG':'ВАШ ОБЛІКОВИЙ ЗАПИС · ВАШІ НАЛАШТУВАННЯ',
      'Tilpass Classroom slik at det passer måten du liker å lære på.':'Налаштуйте Classroom відповідно до свого стилю навчання.',
      'Konto og profil':'Обліковий запис і профіль',
      'Utseende':'Вигляд',
      'Varsler':'Сповіщення',
      'Språk':'Мова',
      'Personvern':'Конфіденційність',
      'PERSONLIG INFORMASJON':'ОСОБИСТА ІНФОРМАЦІЯ',
      'Se kontoinformasjonen som er knyttet til elevprofilen.':'Перегляньте інформацію, пов’язану з профілем учня.',
      'FORHÅNDSVISNING':'ПОПЕРЕДНІЙ ПЕРЕГЛЯД',
      'Visningsnavn':'Ім’я профілю',
      'Kontotype':'Тип облікового запису',
      'Demonstrasjon':'Демонстраційний',
      'E-postadresse':'Електронна адреса',
      'Ikke koblet til ennå':'Ще не підключено',
      'Passord':'Пароль',
      'Ikke aktivert':'Не активовано',
      'Redigering av personopplysninger blir tilgjengelig når personlig innlogging er satt opp.':'Редагування особистих даних стане доступним після налаштування персонального входу.',
      'VISUELL OPPLEVELSE':'ВІЗУАЛЬНЕ ОФОРМЛЕННЯ',
      'Velg hvordan Melody Voice Classroom skal vises på denne enheten.':'Оберіть вигляд Melody Voice Classroom на цьому пристрої.',
      'Lyst tema':'Світла тема',
      'Myke, lyse flater':'М’які світлі кольори',
      'Mørkt tema':'Темна тема',
      'Dempet og behagelig':'Стримана та комфортна',
      'Valget lagres automatisk i denne nettleseren.':'Вибір автоматично зберігається в цьому браузері.',
      'HOLD DEG OPPDATERT':'БУДЬТЕ В КУРСІ',
      'Velg hvilke påminnelser du vil ha i den ferdige Classroom-løsningen.':'Оберіть, які нагадування ви хотіли б отримувати в повній версії Classroom.',
      'Påminnelse før undervisning':'Нагадування перед заняттям',
      'En påminnelse før neste sangtime.':'Нагадування перед наступним уроком вокалу.',
      'Nye meldinger fra læreren':'Нові повідомлення від викладача',
      'Få beskjed når læreren sender en melding.':'Отримуйте сповіщення, коли викладач надсилає повідомлення.',
      'Dette er foreløpig bare lagrede demovalg. E-post og push-varsler er ikke koblet til.':'Поки що це лише збережені демонстраційні налаштування. Електронні листи та push-сповіщення ще не підключені.',
      'SPRÅK I CLASSROOM':'МОВА CLASSROOM',
      'Språkvalg for grensesnittet.':'Мова інтерфейсу.',
      'Norsk bokmål':'Норвезька букмол',
      'Aktivt demospråk':'Активна мова демонстраційної версії',
      'Flere språk kan legges til når oversettelsene for Classroom er klare.':'Інші мови можна буде додати після завершення перекладу Classroom.',
      'KONTO OG DATA':'ОБЛІКОВИЙ ЗАПИС І ДАНІ',
      'En tydelig oversikt over hvordan demoversjonen fungerer.':'Як працює демонстраційна версія.',
      'Dette er en demonstrasjonskonto. Tema og varslingsvalg lagres kun lokalt i nettleseren. Det finnes ennå ingen ekte elevkonto, og ingen personlige data eller innstillinger synkroniseres med en server.':'Це демонстраційний обліковий запис. Тема та параметри сповіщень зберігаються лише локально в браузері. Справжнього облікового запису учня поки немає, а особисті дані й налаштування не синхронізуються із сервером.',
      'Velkommen til timen':'Ласкаво просимо на заняття',
      'DEMO · IKKE LIVE':'ДЕМО · НЕ В ЕФІРІ',
      'PRIVAT LEKSJON':'ІНДИВІДУАЛЬНЕ ЗАНЯТТЯ',
      'VIDEOOMRÅDE':'ВІДЕОЗОНА',
      'ALONA KRYSAN':'АЛОНА КРИСАН',
      'VOKALPEDAGOG':'ВИКЛАДАЧКА ВОКАЛУ',
      'KAMERA ER IKKE TILKOBLET':'КАМЕРУ НЕ ПІДКЛЮЧЕНО',
      'DIN PLASS':'ВАШЕ МІСЦЕ',
      'Videotilkobling kommer i neste utviklingsfase':'Відеозв’язок буде додано на наступному етапі розробки',
      'Et trygt rom for utvikling.':'Безпечний простір для розвитку.',
      'Video, lyd og undervisningsverktøy kobles til når Classroom er ferdig utviklet.':'Відео, звук та навчальні інструменти буде підключено після завершення розробки Classroom.',
      'Verktøy for timen.':'Інструменти для заняття.',
      'De viktigste hjelpemidlene — samlet i ett enkelt undervisningsrom.':'Найважливіші інструменти — в одній зручній навчальній кімнаті.',
      'Interaktivt piano':'Інтерактивне піаніно',
      'Spill og øv sammen':'Грайте та практикуйтеся разом',
      'Felles tavle':'Спільна дошка',
      'Tegn, skriv og forklar':'Малюйте, пишіть і пояснюйте',
      'Noter og øvelser':'Ноти та вправи',
      'Del materiale til timen':'Матеріали для заняття',
      'Chat':'Чат',
      'Små beskjeder underveis':'Короткі повідомлення під час заняття',
      'SNART':'СКОРО',
      'ET PRIVAT UTVIKLINGSPROSJEKT':'ПРИВАТНИЙ ПРОЄКТ У РОЗРОБЦІ',
      'Åpne meny':'Відкрити меню',
      'Hovedmeny':'Головне меню',
      'Mikrofon':'Мікрофон',
      'Kamera':'Камера',
      'Del skjerm':'Поділитися екраном',
      'Kalender':'Календар',
      'Husk å varme opp stemmen før neste time. Vi sees snart!':'Не забудьте розігріти голос перед наступним заняттям. До зустрічі!',
      'Melody Voice Classroom — ditt personlige rom for sangundervisning.':'Melody Voice Classroom — ваш особистий простір для занять вокалом.',
      'Et personlig digitalt rom for sangundervisning.':'Особистий цифровий простір для занять вокалом.',
      'Melody Voice Classroom — privat forhåndsvisning av det digitale undervisningsrommet.':'Melody Voice Classroom — приватний попередній перегляд цифрового навчального простору.',
      'Til oversikt':'До огляду','⌘ K':'⌘ K','t':'год',
      '+ 25 min siden sist uke':'+ 25 хв порівняно з минулим тижнем',
      '09:00 · Øvelse':'09:00 · Вправа','11:00 · Eksempel':'11:00 · Приклад',
      '16:00 · Øvelse':'16:00 · Вправа','16:00 · Eksempel':'16:00 · Приклад',
      'SE ALLE ↗':'ПЕРЕГЛЯНУТИ ВСЕ ↗','7. desember · 10 min':'7 грудня · 10 хв',
      '9. desember · 15 min':'9 грудня · 15 хв','TEKNIKK · 8 MIN':'ТЕХНІКА · 8 ХВ',
      'RESONANS · 6 MIN':'РЕЗОНАНС · 6 ХВ','REPERTOAR · PDF':'РЕПЕРТУАР · PDF',
      'Eksempelmelding · 10:24':'Демонстраційне повідомлення · 10:24',
      '© MELODY VOICE CLASSROOM':'© MELODY VOICE CLASSROOM',
      'Tilbake til Melody Voice Classroom':'Назад до Melody Voice Classroom',
      'Om Melody Voice Classroom':'Про Melody Voice Classroom',
      'Forhåndsvisning av undervisningsrommet':'Попередній перегляд навчального простору',
      'Forhåndsvisning av videorommet':'Попередній перегляд відеокімнати',
      'Alona Krysan, vokalpedagog':'Алона Крисан, викладачка вокалу',
      'Eksempler på samtalekontroller':'Приклади елементів керування дзвінком',
      'Din læringsstatus':'Ваш навчальний прогрес','Eksempel på ukeplan':'Приклад тижневого розкладу',
      'Innstillingsmeny':'Меню налаштувань','Velg fargetema':'Оберіть кольорову тему',
      'Mørkt tema er aktivert og lagret i denne nettleseren.':'Темну тему ввімкнено та збережено в цьому браузері.',
      'Lyst tema er aktivert og lagret i denne nettleseren.':'Світлу тему ввімкнено та збережено в цьому браузері.',
      'Temaet er endret, men nettleseren tillater ikke lagring av valget.':'Тему змінено, але браузер не дозволяє зберегти цей вибір.',
      'AKTIVT':'АКТИВНО',
      'Velg NO, UA eller RU fra språkmenyen øverst på siden. Språkvalget synkroniseres mellom Classroom-sidene i denne nettleseren.':'Оберіть NO, UA або RU у мовному меню у верхній частині сторінки. Вибір мови синхронізується між сторінками Classroom у цьому браузері.'
,
      'Melody Voice Classroom — et personlig digitalt rom for sangundervisning, øvelser og læringsmateriell.':'Melody Voice Classroom — особистий цифровий простір для занять вокалом, вправ і навчальних матеріалів.',
      'PERSONLIG':'ОСОБИСТЕ','SANGUNDERVISNING':'НАВЧАННЯ ВОКАЛУ',
      'PLANLEGGING':'ПЛАНУВАННЯ','EKSEMPELPLAN':'ПРИКЛАД РОЗКЛАДУ','NOTER':'НОТИ',
      'KOMMUNIKASJON':'СПІЛКУВАННЯ','INNSTILLINGER':'НАЛАШТУВАННЯ',
      'UNDERVISNINGSROM':'НАВЧАЛЬНА КІМНАТА','ELEV':'УЧЕНЬ','DU':'ВИ','DEMO':'ДЕМО',
      'Tilbake til Classroom':'Назад до Classroom',
      'Min pakke':'Мій пакет занять',
      'AKTIV':'АКТИВНИЙ',
      'DIN AKTIVE PAKKE':'ВАШ АКТИВНИЙ ПАКЕТ',
      'MIN':'ХВ',
      'Individuell sangundervisning':'Індивідуальні заняття з вокалу',
      'Med Alona Krysan':'З Алонаю Крисан',
      'TIMER IGJEN':'ЗАЛИШИЛОСЯ УРОКІВ',
      'av 4 timer':'із 4 уроків',
      'PAKKEFREMGANG':'ПРОГРЕС ПАКЕТА',
      '2 av 4 gjennomført':'2 із 4 проведено',
      'BRUKT':'ПРОВЕДЕНО',
      'IGJEN':'ЗАЛИШИЛОСЬ',
      'Alle pakker inneholder 4 timer. Velg mellom 30, 45 eller 60 minutter per time.':'Кожен пакет містить 4 заняття. Тривалість одного заняття — 30, 45 або 60 хвилин.',
      '2 av 4 timer gjennomført':'Проведено 2 із 4 уроків',
      'To timer gjennomført, to timer gjenstår':'Два уроки проведено, два залишилося'
    },
    ru: {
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
      'To timer gjennomført, to timer gjenstår':'Два урока проведено, два осталось'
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
})();