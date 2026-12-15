import { test, expect } from "@playwright/test";
test.beforeEach(async({page})=>{
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:8765")return route.abort();
    if(url.pathname.endsWith(".js")&&!url.pathname.endsWith("/language.js"))return route.fulfill({contentType:"application/javascript",body:""});
    return route.continue();
  });
});
test("all active Classroom pages load the selected language, including student login",async({page})=>{
  await page.goto("/classroom/index.html");
  await page.evaluate(()=>localStorage.setItem("melodyVoiceLanguage","uk"));
  for(const name of ["index","account","accept-invitation","confirm-email","login","privacy","help-support","settings","dashboard","student-calendar","student-login","student-materials","student-messages","teacher-calendar","teacher-dashboard","teacher-materials","teacher-messages","teacher-packages","teacher-settings","teacher-students","teacher-subscription","lesson"]){
    await page.goto("/classroom/"+name+".html");
    await expect(page.locator("html"),name).toHaveAttribute("lang","uk");
    expect(await page.evaluate(()=>window.classroomTranslateText("Velg kamera")),name).toBe("Вибрати камеру");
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
