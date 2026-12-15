import { supabase } from "./core/supabase-client.js";
import { initializeLessonStudioTools } from "./lesson-studio-tools.js?v=20261215-realtime1";

const lessonId = new URLSearchParams(window.location.search).get("lesson_id");
const container = document.getElementById("jitsi-container");
const placeholder = document.getElementById("lesson-room-placeholder");
const statusNode = document.getElementById("lesson-room-status");
const badge = document.getElementById("lesson-room-badge");
const sessionDetail = document.getElementById("lesson-session-detail");
const homeLink = document.getElementById("lessonHomeLink");
const exitLink = document.getElementById("lessonExitLink");
const prejoin = document.getElementById("lesson-prejoin");
const previewVideo = document.getElementById("prejoin-video");
const previewEmpty = document.getElementById("prejoin-preview-empty");
const nameInput = document.getElementById("prejoin-name");
const cameraSelect = document.getElementById("prejoin-camera");
const microphoneSelect = document.getElementById("prejoin-microphone");
const cameraToggle = document.getElementById("prejoin-camera-toggle");
const micToggle = document.getElementById("prejoin-mic-toggle");
const cameraLabel = document.getElementById("prejoin-camera-label");
const micLabel = document.getElementById("prejoin-mic-label");
const hint = document.getElementById("prejoin-hint");
const joinButton = document.getElementById("prejoin-join");
let meetingApi = null;
let disposed = false;
let roomData = null;
let previewStream = null;
let cameraEnabled = false;
let microphoneEnabled = false;
let studioTools = null;
let studioToolsInitPromise = null;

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
  if (prejoin) prejoin.hidden = true;
}
function setWorkspaceMode(mode) {
  const allowed = new Set(["video", "piano", "pdf", "link"]);
  if (!allowed.has(mode)) return;
  const frame = document.getElementById("lesson-workspace-frame");
  const panel = document.getElementById("lesson-studio-workspace");
  const tabs = document.getElementById("workspace-mode-tabs");
  if (!frame || !panel) return;

  frame.dataset.mode = mode;
  panel.hidden = mode === "video";
  if (tabs) tabs.hidden = false;
  const score = document.getElementById("studio-score-panel");
  const piano = document.getElementById("studio-piano-panel");
  const link = document.getElementById("studio-link-panel");
  if (score) score.hidden = mode !== "pdf";
  if (piano) piano.hidden = mode !== "piano";
  if (link) link.hidden = mode !== "link";

  const title = document.getElementById("workspace-panel-title");
  if (title) {
    title.textContent = ({
      piano: "Interaktivt piano.",
      pdf: "Noter og partitur.",
      link: "Eksterne ressurser."
    })[mode] || "Musikkrommet.";
  }
  document.querySelectorAll("[data-room-mode]").forEach((button) => {
    const active = button.dataset.roomMode === mode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

document.querySelectorAll("[data-room-mode]").forEach((button) => {
  button.addEventListener("click", async () => {
    const mode = button.dataset.roomMode;
    setWorkspaceMode(mode);
    if (studioTools?.broadcastMode) await studioTools.broadcastMode(mode);
  });
});
window.addEventListener("lesson-workspace-mode", (event) => {
  setWorkspaceMode(event.detail?.mode);
});

function handleDashboardNavigation(event, link, message) {
  if (!link || link.dataset.roleReady === "true") return;
  event.preventDefault();
  setStatus(message);
}

homeLink?.addEventListener("click", (event) => {
  handleDashboardNavigation(event, homeLink, "Kontrollerer kontoen din før vi åpner oversikten …");
});
exitLink?.addEventListener("click", (event) => {
  handleDashboardNavigation(event, exitLink, "Kontrollerer kontoen din før vi avslutter rommet og åpner oversikten …");
});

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
async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const devices = await navigator.mediaDevices.enumerateDevices();
  const fill = (select, kind, fallback) => {
    const selected = select.value;
    const items = devices.filter((device) => device.kind === kind);
    select.replaceChildren(new Option(fallback, ""));
    for (const device of items) select.add(new Option(device.label || `${fallback} ${select.length}`, device.deviceId));
    if (items.some((device) => device.deviceId === selected)) select.value = selected;
  };
  fill(cameraSelect, "videoinput", "Standard kamera");
  fill(microphoneSelect, "audioinput", "Standard mikrofon");
}
function stopPreview() {
  previewStream?.getTracks().forEach((track) => track.stop());
  previewStream = null;
  if (previewVideo) { previewVideo.srcObject = null; previewVideo.hidden = true; }
}
async function updatePreview() {
  stopPreview();
  if (!cameraEnabled && !microphoneEnabled) {
    if (previewEmpty) previewEmpty.hidden = false;
    hint.textContent = "Kamera og mikrofon er avslått til du velger å slå dem på.";
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    hint.textContent = "Nettleseren støtter ikke kamera- og mikrofontilgang her.";
    cameraEnabled = false;
    microphoneEnabled = false;
    syncToggleLabels();
    return;
  }
  try {
    const constraints = {
      audio: microphoneEnabled ? (microphoneSelect.value ? { deviceId: { exact: microphoneSelect.value } } : true) : false,
      video: cameraEnabled ? (cameraSelect.value ? { deviceId: { exact: cameraSelect.value } } : true) : false
    };
    previewStream = await navigator.mediaDevices.getUserMedia(constraints);
    if (previewVideo) { previewVideo.srcObject = previewStream; previewVideo.hidden = !cameraEnabled; }
    if (previewEmpty) previewEmpty.hidden = cameraEnabled;
    hint.textContent = "Enhetene er klare. Forhåndsvisningen vises bare for deg.";
    await refreshDevices();
  } catch (error) {
    cameraEnabled = false;
    microphoneEnabled = false;
    stopPreview();
    if (previewEmpty) previewEmpty.hidden = false;
    hint.textContent = error?.name === "NotAllowedError"
      ? "Nettleseren blokkerte tilgang. Tillat kamera og mikrofon i nettleserens innstillinger."
      : "Kunne ikke åpne enhetene. Kontroller at kamera og mikrofon ikke brukes av en annen app.";
    syncToggleLabels();
  }
}
function syncToggleLabels() {
  cameraToggle.setAttribute("aria-pressed", String(cameraEnabled));
  micToggle.setAttribute("aria-pressed", String(microphoneEnabled));
  cameraLabel.textContent = cameraEnabled ? "Slå av kamera" : "Slå på kamera";
  micLabel.textContent = microphoneEnabled ? "Slå av mikrofon" : "Slå på mikrofon";
}
async function startPreview() {
  await updatePreview();
  await refreshDevices().catch(() => {});
}
async function joinMeeting() {
  if (!roomData || !window.JitsiMeetExternalAPI || !container) return;
  joinButton.disabled = true;
  joinButton.querySelector("span").textContent = "Kobler til undervisningsrommet …";
  setStatus("Kobler til undervisningsrommet …");
  const displayName = nameInput.value.trim() || roomData.display_name || "Melody Voice";
  const selectedCamera = cameraSelect.value;
  const selectedMicrophone = microphoneSelect.value;
  stopPreview();
  if (prejoin) prejoin.hidden = true;
  try {
    const lang = ({ no: "no", uk: "uk", ru: "ru" }[document.documentElement.lang] || "en");
    meetingApi = new window.JitsiMeetExternalAPI("8x8.vc", {
      roomName: roomData.room_name,
      jwt: roomData.jwt,
      parentNode: container,
      width: "100%",
      height: "100%",
      lang,
      userInfo: { displayName },
      configOverwrite: {
        prejoinConfig: { enabled: false },
        startWithAudioMuted: !microphoneEnabled,
        startWithVideoMuted: !cameraEnabled,
        toolbarButtons: [
          "microphone", "camera", "desktop", "chat", "raisehand",
          "participants-pane", "tileview", "settings", "hangup"
        ]
      }
    });
    meetingApi.addEventListener("videoConferenceJoined", async () => {
      setStatus("Du er inne i undervisningsrommet.");
      const modeTabs = document.getElementById("workspace-mode-tabs");
      if (modeTabs) modeTabs.hidden = false;
      setWorkspaceMode("video");
      if (!studioToolsInitPromise) {
        studioToolsInitPromise = initializeLessonStudioTools({ lessonId, roomData });
      }
      try {
        studioTools = await studioToolsInitPromise;
      } catch (studioError) {
        console.error("Lesson studio tools initialization failed", {
          message: studioError?.message || "Unknown error"
        });
        const syncStatus = document.getElementById("studio-sync-status");
        if (syncStatus) {
          syncStatus.textContent = "VERKTØY UTILGJENGELIGE";
          syncStatus.dataset.state = "error";
        }
      }
      if (selectedCamera) {
        try { await meetingApi.setVideoInputDevice(selectedCamera); } catch { /* Device selection is best effort. */ }
      }
      if (selectedMicrophone) {
        try { await meetingApi.setAudioInputDevice(selectedMicrophone); } catch { /* Device selection is best effort. */ }
      }
    });
    meetingApi.addEventListener("videoConferenceLeft", () => {
      setWorkspaceMode("video");
      setStatus("Du har forlatt videorommet. Timen er fortsatt planlagt.");
    });
    meetingApi.addEventListener("readyToClose", () => {
      studioTools?.destroy?.();
      setWorkspaceMode("video");
      setStatus("Videorommet er lukket. Timen er fortsatt planlagt.");
    });
    meetingApi.addEventListener("errorOccurred", () => setStatus("Det oppstod en feil i videoforbindelsen. Prøv å laste inn siden på nytt.", true));
    if (badge) badge.textContent = roomData.role === "teacher" ? "LÆRER · MODERATOR" : "ELEV · DELTAKER";
  } catch (error) {
    showRoomError(error?.message || "Kunne ikke koble til videorommet.");
  }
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
  const homeRoute = data.role === "teacher"
    ? "./teacher-dashboard.html"
    : data.role === "student"
      ? "./dashboard.html"
      : null;
  if (!homeRoute) throw new Error("Fant ingen gyldig oversikt for denne kontorollen.");
  const dashboardLabel = data.role === "teacher" ? "læreroversikten" : "elevoversikten";
  [homeLink, exitLink].filter(Boolean).forEach((link) => {
    link.href = homeRoute;
    link.dataset.roleReady = "true";
    link.setAttribute(
      "aria-label",
      link === exitLink
        ? `Avslutt undervisningsrommet og gå tilbake til ${dashboardLabel}`
        : `Til ${dashboardLabel}`
    );
    link.title = link === exitLink
      ? `Avslutt undervisningsrommet og gå tilbake til ${dashboardLabel}`
      : `Til ${dashboardLabel}`;
  });
  roomData = data;
  if (sessionDetail) {
    const subject = data.subject ? String(data.subject) : "Privat undervisning";
    const duration = Number(data.duration_minutes);
    sessionDetail.textContent = duration > 0 ? `${subject} · ${duration} MIN` : subject;
  }
  if (nameInput) nameInput.value = data.display_name || "";
  setStatus("Tilgang godkjent. Gjør deg klar til timen.");
  await loadJitsiScript(data.app_id);
  if (disposed) return;
  if (placeholder) placeholder.hidden = true;
  if (prejoin) prejoin.hidden = false;
  if (badge) badge.textContent = data.role === "teacher" ? "LÆRER · KLAR" : "ELEV · KLAR";
  joinButton.disabled = false;
  await refreshDevices().catch(() => {});
}
cameraToggle?.addEventListener("click", async () => {
  cameraEnabled = !cameraEnabled;
  syncToggleLabels();
  await startPreview();
});
micToggle?.addEventListener("click", async () => {
  microphoneEnabled = !microphoneEnabled;
  syncToggleLabels();
  await startPreview();
});
cameraSelect?.addEventListener("change", () => { if (cameraEnabled) startPreview(); });
microphoneSelect?.addEventListener("change", () => { if (microphoneEnabled) startPreview(); });
joinButton?.addEventListener("click", joinMeeting);
window.addEventListener("pagehide", () => {
  disposed = true;
  stopPreview();
  studioTools?.destroy?.();
  meetingApi?.dispose();
}, { once: true });

startLessonRoom().catch((error) => {
  console.error("Lesson room initialization failed", { message: error?.message || "Unknown error" });
  showRoomError(error?.message || "Prøv igjen om litt.");
});
