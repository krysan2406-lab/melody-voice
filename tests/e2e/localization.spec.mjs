import { test, expect } from "@playwright/test";
import fs from "node:fs";
test.beforeEach(async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith(".js")&&!url.pathname.endsWith("/language.js"))return route.fulfill({contentType:"application/javascript",body:""});
    return route.continue();
  });
});
test("all active Classroom pages load the selected language, including student login",async({page})=>{
  test.setTimeout(120000);
  await page.goto("/classroom/index.html");
  for(const lang of ["no","uk","ru","en"]){
    await page.evaluate(lang=>localStorage.setItem("melodyVoiceLanguage",lang),lang);
    for(const file of fs.readdirSync("classroom").filter(name=>name.endsWith(".html")&&name!=="lesson-native-prototype.html")){
      await page.goto("/classroom/"+file);
      await expect(page.locator("html"),file).toHaveAttribute("lang",lang);
      expect(await page.evaluate(()=>window.classroomTranslateText("Velg kamera")),file).toBe({no:"Velg kamera",en:"Choose camera",uk:"Вибрати камеру",ru:"Выбрать камеру"}[lang]);
    }
  }
});
test("language changes preserve dynamic sources, messages and select values",async({page})=>{
  await page.goto("/classroom/student-login.html");
  await page.evaluate(()=>{
    const block=document.createElement("div");
    block.id="translation-test";
    block.innerHTML='<p id="live-status">Meldingen er sendt.</p><p class="message-bubble" id="own-message">Meldingen er sendt.</p><select id="implicit-option"><option>Vokal</option></select><button id="test-title" title="Velg kamera">Test</button>';
    document.body.append(block);
  });
  async function change(language){
    await page.evaluate(lang=>{const item=document.querySelector('.language-menu [data-lang="'+lang+'"]');item.click();},language);
    await expect(page.locator("html")).toHaveAttribute("lang",language);
  }
  await change("uk");
  await expect(page.locator("#live-status")).toHaveText("Повідомлення надіслано.");
  await expect(page.locator("#own-message")).toHaveText("Meldingen er sendt.");
  await expect(page.locator("#implicit-option")).toHaveValue("Vokal");
  await expect(page.locator("#test-title")).toHaveAttribute("title","Вибрати камеру");
  await page.evaluate(()=>{document.getElementById("live-status").firstChild.nodeValue="Undervisningstimen er flyttet";document.getElementById("test-title").title="Velg mikrofon";});
  await expect(page.locator("#live-status")).toHaveText("Урок перенесено");
  await change("ru");
  await expect(page.locator("#live-status")).toHaveText("Урок перенесён");
  await expect(page.locator("#test-title")).toHaveAttribute("title","Выбрать микрофон");
  await change("no");
  await expect(page.locator("#live-status")).toHaveText("Undervisningstimen er flyttet");
  await expect(page.locator("#test-title")).toHaveAttribute("title","Velg mikrofon");
  await expect(page.locator("#implicit-option")).toHaveValue("Vokal");
});


test("payment log chart labels and lesson quantities switch reversibly",async({page})=>{
  await page.goto("/classroom/teacher-revenue.html");
  for(const lang of ["uk","ru","no"]){
    await page.evaluate(lang=>document.querySelector('.language-menu [data-lang="'+lang+'"]').click(),lang);
    await expect(page.locator('html')).toHaveAttribute('lang',lang);
    await expect(page.locator('.revenue-welcome h1')).toContainText({uk:"Огляд платежів",ru:"Обзор платежей",no:"Betalingsoversikt"}[lang]);
    await expect(page.locator("#paymentChartTitle")).toHaveText({uk:"Динаміка записаних оплат",ru:"Динамика записанных оплат",no:"Registrerte betalinger over tid"}[lang]);
    await expect(page.locator('[data-chart-period="week"]')).toHaveText({uk:"Цього тижня",ru:"На этой неделе",no:"Denne uken"}[lang]);
    await expect(page.locator('[data-chart-period="halfYear"]')).toHaveText({uk:"6 місяців",ru:"6 месяцев",no:"6 måneder"}[lang]);
    expect(await page.evaluate(()=>window.classroomTranslateText("2 gjennomførte timer"))).toBe({uk:"2 проведені заняття",ru:"2 проведённых занятия",no:"2 gjennomførte timer"}[lang]);
  }
  await page.evaluate(()=>localStorage.setItem("melodyVoiceLanguage","en"));
  await page.goto("/classroom/teacher-revenue.html");
  await expect(page.locator('html')).toHaveAttribute('lang',"en");
  await expect(page.locator("#paymentChartTitle")).toHaveText("Recorded payments over time");
  await expect(page.locator('[data-chart-period="week"]')).toHaveText("This week");
  await expect(page.locator('[data-chart-period="year"]')).toHaveText("1 year");

  await page.goto("/classroom/teacher-settings.html");
  await page.evaluate(()=>document.querySelector('.language-menu [data-lang="uk"]').click());
  await expect(page.locator('input[name="availableFrom"]')).toHaveValue("10:00");
  await expect(page.locator('input[name="availableFrom"]')).toHaveAttribute("data-time-format","24h");
  await expect(page.locator('input[name="availableTo"]')).toHaveValue("18:00");
  await expect(page.locator('select[name="packageSize"]')).toHaveCount(0);
  await expect(page.locator('select[name="cancellationHours"]')).toHaveCount(0);
});

test("English selection translates settings and remains selected after navigation",async({page})=>{
  await page.goto("/classroom/teacher-settings.html");
  await page.locator('.language-menu [data-lang="en"]').evaluate(el=>el.click());
  await expect(page.locator("html")).toHaveAttribute("lang","en");
  await expect(page.locator(".teacher-settings-nav")).toContainText("Profile and studio");
  await expect(page.locator("#teacherLanguageSetting")).toHaveValue("en");
  await page.goto("/classroom/student-login.html");
  await expect(page.locator("html")).toHaveAttribute("lang","en");
  await expect(page.locator(".language-trigger")).toContainText("EN");
  expect(await page.evaluate(()=>window.classroomTranslateText("Kunne ikke logge inn. Kontroller opplysningene."))).toBe("Could not sign in. Check your details.");
});


test("teacher package card labels switch correctly in all supported languages", async ({page}) => {
  await page.goto("/classroom/teacher-packages.html");
  const expected = {
    no: {
      subject: "Vokal", durationUnit: "min", total: "totalt", remaining: "igjen", reserved: "reservert",
      available: "tilgjengelig for planlegging", purchased: "Kjøpt", paid: "Betalt",
      progress: "PAKKEFREMGANG", schedule: "Planlegg undervisning", edit: "Rediger plan"
    },
    uk: {
      subject: "Вокал", durationUnit: "хв", total: "загалом", remaining: "залишилося", reserved: "зарезервовано",
      available: "доступно для планування", purchased: "Придбано", paid: "Оплачено",
      progress: "ПРОГРЕС ПАКЕТА", schedule: "Планувати заняття", edit: "Редагувати план"
    },
    ru: {
      subject: "Вокал", durationUnit: "мин", total: "всего", remaining: "осталось", reserved: "зарезервировано",
      available: "доступно для планирования", purchased: "Куплено", paid: "Оплачено",
      progress: "ПРОГРЕСС ПАКЕТА", schedule: "Запланировать занятие", edit: "Редактировать план"
    },
    en: {
      subject: "Voice", durationUnit: "min", total: "total", remaining: "remaining", reserved: "reserved",
      available: "available for scheduling", purchased: "Purchased", paid: "Paid",
      progress: "PACKAGE PROGRESS", schedule: "Schedule lesson", edit: "Edit plan"
    }
  };
  for (const language of ["no", "uk", "ru", "en"]) {
    await page.evaluate(lang => {
      const button = document.querySelector('.language-menu [data-lang="' + lang + '"]');
      if (button) button.click();
      else {
        localStorage.setItem("melodyVoiceLanguage", lang);
        location.reload();
      }
    }, language);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    const actual = await page.evaluate(() => {
      const t = window.classroomTranslateText;
      return {
        subject: t("Vokal"),
        durationUnit: t("min"),
        total: t("totalt"),
        remaining: t("igjen"),
        reserved: t("reservert"),
        available: t("tilgjengelig for planlegging"),
        purchased: t("Kjøpt"),
        paid: t("Betalt"),
        progress: t("PAKKEFREMGANG"),
        schedule: t("Planlegg undervisning"),
        edit: t("Rediger plan")
      };
    });
    expect(actual, language).toEqual(expected[language]);
  }
});


test("live lesson room language selector changes room copy in every supported language", async ({ page }) => {
  await page.goto("/classroom/lesson.html");
  const trigger = page.locator(".language-trigger");
  const label = page.locator(".room-timer-label");
  const cases = [
    ["no", "NO", "Tid i rommet"],
    ["uk", "UA", "Час у кімнаті"],
    ["ru", "RU", "Время в комнате"],
    ["en", "EN", "Time in room"]
  ];
  for (const [language, code, expectedLabel] of cases) {
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const option = page.locator('.language-menu [data-lang="' + language + '"]');
    await expect(option).toBeVisible();
    await option.click();
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(trigger).toContainText(code);
    await expect(label).toHaveText(expectedLabel);
    await expect(page.locator(".language-menu")).toBeHidden();
  }
});

test("student lesson room translates page content without translating teacher-provided values", async ({ page }) => {
  await page.goto("/classroom/student-lesson-room.html");
  await page.locator("#roomLessonTopic").evaluate(el => {
    el.hidden = false;
    el.textContent = "Teacher-provided song title";
  });
  await page.locator("#roomLessonDate").evaluate(el => { el.textContent = "Wednesday 7 January"; });
  await page.locator("#roomLessonTime").evaluate(el => { el.textContent = "10:00 – 11:00"; });
  await page.locator("#roomLessonDuration").evaluate(el => { el.textContent = "45 min"; });

  const expected = {
    uk: ["Навчальна кімната", "Переглянути календар"],
    ru: ["Учебная комната", "Посмотреть календарь"],
    en: ["Classroom", "View calendar"],
    no: ["Undervisningsrom", "Se kalenderen"]
  };
  for (const language of ["uk", "ru", "en", "no"]) {
    await page.locator(".language-trigger").click();
    await page.locator('.language-menu [data-lang="' + language + '"]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("#roomPageTitle")).toHaveText(expected[language][0]);
    await expect(page.locator("#roomCalendarLink")).toHaveText(expected[language][1]);
    await expect(page.locator("#roomLessonTopic")).toHaveText("Teacher-provided song title");
    await expect(page.locator("#roomLessonDate")).toHaveText("Wednesday 7 January");
    await expect(page.locator("#roomLessonTime")).toHaveText("10:00 – 11:00");
    await expect(page.locator("#roomLessonDuration")).toHaveText("45 min");
  }
});
