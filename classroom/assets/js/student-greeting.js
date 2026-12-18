import { getStudentContext } from "./student-auth-context.js?v=20261218-bodyemailfix1";

// Keep the same time-of-day boundaries as the teacher dashboard:
// night 22–05, morning 05–11, day 11–17, evening 17–22.
const translations = {
  en: { night: "Good evening", morning: "Good morning", day: "Good afternoon", evening: "Good evening" },
  no: { night: "God natt", morning: "God morgen", day: "God dag", evening: "God kveld" },
  uk: { night: "Доброї ночі", morning: "Доброго ранку", day: "Добрий день", evening: "Добрий вечір" },
  ru: { night: "Доброй ночи", morning: "Доброе утро", day: "Добрый день", evening: "Добрый вечер" }
};

function makeClock(timezone) {
  const options = { hour: "2-digit", hourCycle: "h23" };
  try {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: timezone || "Europe/Oslo" });
  } catch {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "Europe/Oslo" });
  }
}

function getPeriod(clock, now) {
  const hour = Number(clock.formatToParts(now).find(part => part.type === "hour")?.value);
  return hour < 5 || hour >= 22 ? "night" : hour < 11 ? "morning" : hour < 17 ? "day" : "evening";
}

async function initializeGreeting() {
  const heading = document.getElementById("studentWelcomeHeading");
  if (!heading) return;
  let context;
  try { context = await getStudentContext(); }
  catch { return; } // The shared student auth loader already handles access errors.
  if (!context) return;

  const firstName = String(context.name || "").trim().split(/\s+/)[0];
  const clock = makeClock(context.timezone);
  // Keep the real name and translated time-of-day greeting out of the generic
  // DOM translator. The greeting listens to the app-wide language event itself.
  const greeting = document.createElement("span");
  greeting.id = "studentGreeting";
  greeting.setAttribute("data-no-i18n", "");
  const heart = document.createElement("em");
  heart.textContent = "♡";
  heading.replaceChildren(greeting, document.createTextNode(" "), heart);

  function update() {
    const language = window.classroomCurrentLanguage?.() || "no";
    const period = getPeriod(clock, new Date());
    const text = (translations[language] || translations.no)[period];
    const value = firstName ? text + ", " + firstName : text;
    if (greeting.textContent !== value) greeting.textContent = value;
  }

  update();
  const timer = window.setInterval(() => {
    if (document.visibilityState === "visible") update();
  }, 60_000);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("focus", update);
  window.addEventListener("pageshow", update);
  window.addEventListener("classroom-language-change", update);
  window.addEventListener("pagehide", event => {
    if (event.persisted) return;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("focus", update);
    window.removeEventListener("pageshow", update);
    window.removeEventListener("classroom-language-change", update);
  });
}

initializeGreeting();
