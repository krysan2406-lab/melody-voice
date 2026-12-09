import { supabase } from "./core/supabase-client.js";

const lessonId = new URLSearchParams(window.location.search).get("lesson_id");
const container = document.getElementById("jitsi-container");
const placeholder = document.getElementById("lesson-room-placeholder");
const statusNode = document.getElementById("lesson-room-status");
const badge = document.getElementById("lesson-room-badge");
const sessionDetail = document.getElementById("lesson-session-detail");
let meetingApi = null;
let disposed = false;

function setStatus(message, isError = false) {
  if (statusNode) statusNode.textContent = message;
  if (placeholder && isError) {
    placeholder.classList.add("is-error");
    const title = placeholder.querySelector("strong");
    const detail = placeholder.querySelector("span:last-child");
    if (title) title.textContent = "Kunne ikke åpne undervisningsrommet";
    if (detail) detail.textContent = message;
  }
  if (badge && isError) badge.textContent = "TILGANG IKKE TILGJENGELIG";
}
function showRoomError(message) {
  setStatus(message, true);
  if (placeholder) placeholder.hidden = false;
}
function loadJitsiScript(appId) {
  return new Promise((resolve, reject) => {
    if (window.JitsiMeetExternalAPI) return resolve();
    const script = document.createElement("script");
    script.src = `https://8x8.vc/${encodeURIComponent(appId)}/external_api.js`;
    script.async = true;
    script.onload = () => window.JitsiMeetExternalAPI ? resolve() : reject(new Error("Jitsi API did not initialize"));
    script.onerror = () => reject(new Error("Could not load the Jitsi meeting service"));
    document.head.append(script);
  });
}
async function startLessonRoom() {
  if (!lessonId) {
    showRoomError("Åpne undervisningsrommet fra en planlagt time i kalenderen.");
    return;
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) {
    window.location.replace("./index.html");
    return;
  }
  setStatus("Kontrollerer at du har tilgang til denne timen …");
  const { data, error } = await supabase.functions.invoke("create-lesson-room-token", {
    body: { lesson_id: lessonId }
  });
  if (error || !data?.jwt || !data?.app_id || !data?.room_name) {
    let message = data?.error || error?.message || "Kunne ikke opprette en sikker videoforbindelse.";
    if (error?.context instanceof Response) {
      try {
        const payload = await error.context.clone().json();
        message = payload?.error || message;
      } catch { /* Keep the safe fallback message. */ }
    }
    throw new Error(message);
  }
  if (sessionDetail) {
    const subject = data.subject ? String(data.subject) : "Privat undervisning";
    const duration = Number(data.duration_minutes);
    sessionDetail.textContent = duration > 0 ? `${subject} · ${duration} MIN` : subject;
  }
  setStatus("Tilgang godkjent. Starter videorommet …");
  await loadJitsiScript(data.app_id);
  if (disposed || !container) return;
  const lang = ({ no: "no", uk: "uk", ru: "ru" }[document.documentElement.lang] || "en");
  meetingApi = new window.JitsiMeetExternalAPI("8x8.vc", {
    roomName: data.room_name,
    jwt: data.jwt,
    parentNode: container,
    width: "100%",
    height: "100%",
    lang,
    userInfo: { displayName: data.display_name },
    configOverwrite: {
      prejoinConfig: { enabled: true },
      startWithAudioMuted: true,
      startWithVideoMuted: true,
      toolbarButtons: [
        "microphone", "camera", "desktop", "chat", "raisehand",
        "participants-pane", "tileview", "settings", "hangup"
      ]
    }
  });
  if (placeholder) placeholder.hidden = true;
  if (badge) badge.textContent = data.role === "teacher" ? "LÆRER · MODERATOR" : "ELEV · DELTAKER";
  setStatus("Du er koblet til undervisningsrommet.");
  meetingApi.addEventListener("videoConferenceJoined", () => setStatus("Du er inne i undervisningsrommet."));
  meetingApi.addEventListener("videoConferenceLeft", () => setStatus("Du har forlatt videorommet. Timen er fortsatt planlagt."));
  meetingApi.addEventListener("readyToClose", () => setStatus("Videorommet er lukket. Timen er fortsatt planlagt."));
  meetingApi.addEventListener("errorOccurred", () => setStatus("Det oppstod en feil i videoforbindelsen. Prøv å laste inn siden på nytt.", true));
}
window.addEventListener("pagehide", () => { disposed = true; meetingApi?.dispose(); }, { once: true });
startLessonRoom().catch((error) => {
  console.error("Lesson room initialization failed", { message: error?.message || "Unknown error" });
  showRoomError(error?.message || "Prøv igjen om litt.");
});
