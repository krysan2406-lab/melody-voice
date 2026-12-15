import { supabase } from "./core/supabase-client.js";
import { initializeLessonStudioTools } from "./lesson-studio-tools.js?v=20261215-realtime1";

const lessonId = new URLSearchParams(window.location.search).get("lesson_id");
const $ = (id) => document.getElementById(id);

const WORKSPACE_LAYOUTS = {
  // Every state keeps the teacher/student camera row. Solo tools and templates
  // are separate states so toolbar buttons can always exit a combined template.
  video: { video: true, resource: false, notes: false, piano: false, materials: false, label: "Video" },
  notes: { video: true, resource: false, notes: true, piano: false, materials: false, label: "Noter" },
  piano: { video: true, resource: false, notes: false, piano: true, materials: false, label: "Piano" },
  materials: { video: true, resource: false, notes: false, piano: false, materials: true, label: "Materiell" },
  "video-notes": { video: true, resource: true, notes: true, piano: false, materials: false, label: "Video + noter" },
  "video-piano": { video: true, resource: true, notes: false, piano: true, materials: false, label: "Video + piano" },
  "notes-piano": { video: true, resource: false, notes: true, piano: true, materials: false, label: "Noter + piano" }
};
const WORKSPACE_MODE_LAYOUTS = {
  video: "video",
  piano: "piano",
  pdf: "notes",
  link: "materials"
};

const state = {
  roomData: null,
  conference: null,
  localTracks: [],
  videoTracks: [],
  mixedAudioTrack: null,
  audioContext: null,
  mixDestination: null,
  pianoOutput: null,
  microphoneStream: null,
  microphoneSource: null,
  microphoneGain: null,
  cameraEnabled: false,
  microphoneEnabled: false,
  previewStream: null,
  studioTools: null,
  connected: false,
  teacherPresent: false,
  joining: false,
  disposed: false,
  tiles: new Map()
};

let lessonInitializationPromise = null;

function getRoleDashboardPath(role) {
  if (role === "teacher") return "./teacher-dashboard.html";
  if (role === "student") return "./dashboard.html";
  return null;
}

async function navigateToRoleDashboard(event) {
  event.preventDefault();
  const link = event.currentTarget;

  if (!state.roomData?.role && lessonInitializationPromise) {
    await lessonInitializationPromise;
  }

  const destination = getRoleDashboardPath(state.roomData?.role);
  if (!destination) {
    setStatus("Kunne ikke bekrefte kontorollen. Oppdater siden og prøv igjen.", "error");
    return;
  }

  link.href = destination;
  window.location.assign(destination);
}

for (const linkId of ["lessonHomeLink", "lessonExitLink"]) {
  const link = $(linkId);
  if (!link) continue;
  link.href = "#role-pending";
  link.setAttribute("aria-disabled", "true");
  link.addEventListener("click", navigateToRoleDashboard);
}

function isWorkspaceFullscreen() {
  const frame = $("lesson-workspace-frame");
  return document.fullscreenElement === frame || frame?.classList.contains("is-fullscreen");
}

function syncWorkspaceFullscreenControl() {
  const button = $("workspace-fullscreen-toggle");
  if (!button) return;
  const active = isWorkspaceFullscreen();
  button.setAttribute("aria-pressed", String(active));
  button.setAttribute("aria-label", active
    ? "Lukk fullskjerm og gå tilbake til siden"
    : "Åpne undervisningsrommet i fullskjerm");
  const label = button.querySelector(".workspace-fullscreen-label");
  if (label) label.textContent = active ? "LUKK FULLSKJERM" : "FULLSKJERM";
  const icon = button.querySelector("[aria-hidden='true']");
  if (icon) icon.textContent = active ? "⛶" : "⛶";
}

async function toggleWorkspaceFullscreen() {
  const frame = $("lesson-workspace-frame");
  if (!frame) return;
  if (document.fullscreenElement === frame) {
    await document.exitFullscreen?.();
    return;
  }
  if (frame.classList.contains("is-fullscreen")) {
    frame.classList.remove("is-fullscreen");
    document.body.classList.remove("workspace-fullscreen-active");
    syncWorkspaceFullscreenControl();
    return;
  }
  if (document.fullscreenElement) await document.exitFullscreen?.();
  if (frame.requestFullscreen) {
    try {
      await frame.requestFullscreen({ navigationUI: "hide" });
      return;
    } catch (error) {
      console.warn("Native fullscreen unavailable; using page fullscreen mode.", {
        message: error?.message || "Unknown error"
      });
    }
  }
  frame.classList.add("is-fullscreen");
  document.body.classList.add("workspace-fullscreen-active");
  syncWorkspaceFullscreenControl();
}

$("workspace-fullscreen-toggle")?.addEventListener("click", () => {
  toggleWorkspaceFullscreen().catch((error) => {
    console.error("Could not toggle lesson fullscreen", { message: error?.message || "Unknown error" });
  });
});

document.addEventListener("fullscreenchange", syncWorkspaceFullscreenControl);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && $("lesson-workspace-frame")?.classList.contains("is-fullscreen")) {
    $("lesson-workspace-frame").classList.remove("is-fullscreen");
    document.body.classList.remove("workspace-fullscreen-active");
    syncWorkspaceFullscreenControl();
  }
});
window.addEventListener("pagehide", () => {
  if ($("lesson-workspace-frame")?.classList.contains("is-fullscreen")) {
    $("lesson-workspace-frame").classList.remove("is-fullscreen");
    document.body.classList.remove("workspace-fullscreen-active");
  }
});

function setStatus(message, isError = false) {
  const node = $("lesson-room-status");
  if (node) node.textContent = message;
  if (isError) {

  }
}

function showError(message) {
  setStatus(message, true);
  $("lesson-room-placeholder").hidden = false;
  $("lesson-prejoin").hidden = true;
  $("meeting-grid").hidden = true;
}

function initializeWorkspaceSplitter() {
  const splitter = $("workspace-splitter");
  const surface = $("jitsi-container");
  if (!splitter || !surface) return;

  const isCompact = () => window.matchMedia("(max-width: 760px)").matches;
  const toolbarHeight = () => isCompact() ? 56 : 66;
  const splitterHeight = 14;
  const minPanelHeight = () => isCompact() ? 180 : 190;
  const minVideoHeight = () => isCompact() ? 120 : 150;
  let panelHeight = isCompact() ? 210 : 270;
  let dragPointerId = null;

  const limits = () => {
    const available = surface.getBoundingClientRect().height;
    const min = minPanelHeight();
    return {
      min,
      max: Math.max(min, available - toolbarHeight() - splitterHeight - minVideoHeight())
    };
  };
  const applyPanelHeight = (value) => {
    const range = limits();
    panelHeight = Math.round(Math.max(range.min, Math.min(range.max, value)));
    surface.style.setProperty("--workspace-piano-height", `${panelHeight}px`);
    splitter.setAttribute("aria-valuemin", String(range.min));
    splitter.setAttribute("aria-valuemax", String(range.max));
    splitter.setAttribute("aria-valuenow", String(panelHeight));
    splitter.setAttribute("aria-valuetext", `${panelHeight} px piano height`);
  };
  const updateFromPointer = (clientY) => {
    const bounds = surface.getBoundingClientRect();
    if (!bounds.height) return;
    const panelTop = clientY + splitterHeight / 2;
    applyPanelHeight(bounds.bottom - toolbarHeight() - panelTop);
  };

  splitter.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragPointerId = event.pointerId;
    splitter.setPointerCapture?.(event.pointerId);
    updateFromPointer(event.clientY);
    event.preventDefault();
  });
  splitter.addEventListener("pointermove", (event) => {
    if (dragPointerId !== event.pointerId) return;
    updateFromPointer(event.clientY);
  });
  const finishDrag = (event) => {
    if (dragPointerId !== event.pointerId) return;
    dragPointerId = null;
    if (splitter.hasPointerCapture?.(event.pointerId)) splitter.releasePointerCapture(event.pointerId);
  };
  splitter.addEventListener("pointerup", finishDrag);
  splitter.addEventListener("pointercancel", finishDrag);
  splitter.addEventListener("lostpointercapture", () => { dragPointerId = null; });
  splitter.addEventListener("keydown", (event) => {
    let next = panelHeight;
    if (event.key === "ArrowUp" || event.key === "ArrowLeft") next += 16;
    else if (event.key === "ArrowDown" || event.key === "ArrowRight") next -= 16;
    else if (event.key === "Home") next = limits().min;
    else if (event.key === "End") next = limits().max;
    else return;
    event.preventDefault();
    applyPanelHeight(next);
  });
  window.addEventListener("resize", () => applyPanelHeight(panelHeight));
  applyPanelHeight(panelHeight);
}

function canUseWorkspaceModes() {
  return state.connected &&
    ["teacher", "student"].includes(state.roomData?.role) &&
    state.studioTools?.isRealtimeConnected?.() === true;
}

function syncWorkspaceModeControls() {
  const enabled = canUseWorkspaceModes();
  document.querySelectorAll("[data-room-mode]").forEach((button) => {
    button.disabled = !enabled;
    button.setAttribute("aria-disabled", String(!enabled));
  });

  const layoutToggle = $("workspace-layout-toggle");
  if (layoutToggle) {
    const participant = ["teacher", "student"].includes(state.roomData?.role);
    layoutToggle.hidden = !participant;
    layoutToggle.disabled = !state.connected ||
      state.studioTools?.isRealtimeConnected?.() !== true;
    layoutToggle.setAttribute("aria-disabled", String(layoutToggle.disabled));
  }
}

function closeWorkspaceLayoutMenu() {
  const menu = $("workspace-layout-menu");
  const toggle = $("workspace-layout-toggle");
  if (menu) menu.hidden = true;
  if (toggle) toggle.setAttribute("aria-expanded", "false");
}

function syncWorkspaceLayoutSelection(layout) {
  document.querySelectorAll("[data-workspace-layout]").forEach((button) => {
    const selected = button.dataset.workspaceLayout === layout;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function setWorkspaceLayout(layout, announce = true) {
  const config = WORKSPACE_LAYOUTS[layout];
  const frame = $("lesson-workspace-frame");
  const container = $("jitsi-container");
  const panel = $("lesson-studio-workspace");
  const meetingGrid = $("meeting-grid");
  if (!config || !frame || !container || !panel) return false;

  // The live teacher/student camera row is permanent for every workspace preset.
  frame.dataset.layout = layout;
  frame.dataset.videoVisible = "true";
  frame.classList.remove("workspace-layout-no-video");
  frame.dataset.mode = layout === "video" ? "video" : "layout";
  container.dataset.layout = layout;
  container.dataset.videoVisible = "true";
  panel.dataset.panel = layout;
  panel.hidden = !(config.resource || config.notes || config.piano || config.materials);

  const videoStage = document.querySelector(".video-stage");
  if (videoStage) videoStage.hidden = false;
  if (meetingGrid) meetingGrid.hidden = false;
  $("studio-score-panel").hidden = !config.notes;
  $("studio-piano-panel").hidden = !config.piano;
  $("studio-link-panel").hidden = !(config.resource || config.materials);

  const splitter = $("workspace-splitter");
  if (splitter) splitter.hidden = true;

  const title = $("workspace-panel-title");
  if (title) {
    title.textContent = (config.notes && config.piano) ||
      (config.resource && (config.notes || config.piano))
      ? "Musikkrommet."
      : config.notes ? "Noter." : config.piano ? "Piano." : (config.resource || config.materials) ? "Video." : "Video.";
  }

  const returnButton = panel.querySelector(".studio-return-video");
  if (returnButton) returnButton.hidden = true;

  document.querySelectorAll(".lesson-toolbar-tool[data-room-mode]").forEach((button) => {
    const active = (button.dataset.roomMode === "video" && layout === "video") ||
      (button.dataset.roomMode === "pdf" && config.notes) ||
      (button.dataset.roomMode === "piano" && config.piano) ||
      (button.dataset.roomMode === "link" && config.materials);
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  syncWorkspaceLayoutSelection(layout);
  closeWorkspaceLayoutMenu();
  if (announce && ["teacher", "student"].includes(state.roomData?.role)) {
    state.studioTools?.broadcastLayout?.(layout);
  }
  return true;
}

function setWorkspaceMode(mode, announce = true) {
  const layout = WORKSPACE_MODE_LAYOUTS[mode];
  if (!layout) return false;
  // Tool buttons change only the lower workspace. The persistent camera row is never reset.
  return setWorkspaceLayout(layout, announce);
}

initializeWorkspaceSplitter();

document.querySelectorAll("[data-room-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    if (!canUseWorkspaceModes()) return;
    setWorkspaceMode(button.dataset.roomMode, true);
  });
});

const layoutToggle = $("workspace-layout-toggle");
const layoutMenu = $("workspace-layout-menu");
layoutToggle?.addEventListener("click", () => {
  if (layoutToggle.disabled || !["teacher", "student"].includes(state.roomData?.role)) return;
  const opening = layoutMenu?.hidden === true;
  if (layoutMenu) layoutMenu.hidden = !opening;
  layoutToggle.setAttribute("aria-expanded", String(opening));
});
layoutMenu?.querySelectorAll("[data-workspace-layout]").forEach((button) => {
  button.addEventListener("click", () => {
    if (!["teacher", "student"].includes(state.roomData?.role) || !state.connected || !state.studioTools) return;
    setWorkspaceLayout(button.dataset.workspaceLayout, true);
  });
});
document.addEventListener("click", (event) => {
  if (!event.target.closest?.("#workspace-layout-picker")) closeWorkspaceLayoutMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeWorkspaceLayoutMenu();
});
syncWorkspaceModeControls();

window.addEventListener("lesson-workspace-layout", (event) => {
  const layout = event.detail?.layout;
  if (!WORKSPACE_LAYOUTS[layout]) return;
  setWorkspaceLayout(layout, false);
});

window.addEventListener("lesson-teacher-presence", (event) => {
  state.teacherPresent = event.detail?.present === true;
  syncWorkspaceModeControls();
});

window.addEventListener("lesson-workspace-sync-status", () => {
  syncWorkspaceModeControls();
});

window.addEventListener("lesson-workspace-mode", (event) => {
  const mode = event.detail?.mode;
  if (!["video", "piano", "pdf", "link"].includes(mode)) return;
  setWorkspaceMode(mode, false);
  state.studioTools?.syncModePresence?.(mode, event.detail?.modeUpdatedAt);
});

function syncPrejoinControls() {
  $("prejoin-camera-toggle").setAttribute("aria-pressed", String(state.cameraEnabled));
  $("prejoin-mic-toggle").setAttribute("aria-pressed", String(state.microphoneEnabled));
  $("prejoin-camera-label").textContent = state.cameraEnabled ? "Slå av kamera" : "Slå på kamera";
  $("prejoin-mic-label").textContent = state.microphoneEnabled ? "Slå av mikrofon" : "Slå på mikrofon";
}

function syncCallControls() {
  const mic = $("native-mic-toggle");
  const camera = $("native-camera-toggle");
  const micLabel = state.microphoneEnabled ? "Slå av mikrofon" : "Slå på mikrofon";
  const cameraLabel = state.cameraEnabled ? "Slå av kamera" : "Slå på kamera";

  mic.classList.toggle("is-muted", !state.microphoneEnabled);
  mic.setAttribute("aria-pressed", String(state.microphoneEnabled));
  mic.setAttribute("aria-label", micLabel);
  mic.title = micLabel;

  camera.classList.toggle("is-muted", !state.cameraEnabled);
  camera.setAttribute("aria-pressed", String(state.cameraEnabled));
  camera.setAttribute("aria-label", cameraLabel);
  camera.title = cameraLabel;
}

async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const devices = await navigator.mediaDevices.enumerateDevices();
  const fill = (select, kind, fallback) => {
    const selected = select.value;
    const items = devices.filter((device) => device.kind === kind);
    select.replaceChildren(new Option(fallback, ""));
    items.forEach((device, index) => {
      select.add(new Option(device.label || `${fallback} ${index + 1}`, device.deviceId));
    });
    if (items.some((device) => device.deviceId === selected)) select.value = selected;
  };
  fill($("prejoin-camera"), "videoinput", "Standard kamera");
  fill($("prejoin-microphone"), "audioinput", "Standard mikrofon");
  fill($("native-camera-device"), "videoinput", "Velg kamera");
  fill($("native-microphone-device"), "audioinput", "Velg mikrofon");
  if ($("prejoin-camera").value && $("native-camera-device").querySelector(`option[value="${CSS.escape($("prejoin-camera").value)}"]`)) $("native-camera-device").value = $("prejoin-camera").value;
  if ($("prejoin-microphone").value && $("native-microphone-device").querySelector(`option[value="${CSS.escape($("prejoin-microphone").value)}"]`)) $("native-microphone-device").value = $("prejoin-microphone").value;
}

function stopPreview() {
  state.previewStream?.getTracks().forEach((track) => track.stop());
  state.previewStream = null;
  const video = $("prejoin-video");
  video.srcObject = null;
  video.hidden = true;
  $("prejoin-preview-empty").hidden = false;
}

async function updatePreview() {
  stopPreview();
  if (!state.cameraEnabled && !state.microphoneEnabled) {
    $("prejoin-hint").textContent = "Kamera og mikrofon er avslått til du slår dem på.";
    return;
  }
  try {
    const constraints = {
      audio: state.microphoneEnabled
        ? ($("prejoin-microphone").value ? { deviceId: { exact: $("prejoin-microphone").value } } : true)
        : false,
      video: state.cameraEnabled
        ? ($("prejoin-camera").value ? { deviceId: { exact: $("prejoin-camera").value } } : true)
        : false
    };
    state.previewStream = await navigator.mediaDevices.getUserMedia(constraints);
    const video = $("prejoin-video");
    const previewEmpty = $("prejoin-preview-empty");
    if (state.cameraEnabled) {
      video.srcObject = state.previewStream;
      video.hidden = false;
      previewEmpty.hidden = true;
    }
    $("prejoin-hint").textContent = "Enhetene er klare. Forhåndsvisningen vises bare for deg.";
    await refreshDevices();
  } catch (error) {
    state.cameraEnabled = false;
    state.microphoneEnabled = false;
    stopPreview();
    syncPrejoinControls();
    $("prejoin-hint").textContent = error?.name === "NotAllowedError"
      ? "Nettleseren blokkerte tilgang. Tillat kamera og mikrofon i nettleserinnstillingene."
      : "Kunne ikke åpne enhetene. Kontroller tillatelsene og prøv igjen.";
  }
}

async function loadJitsiLibrary() {
  if (window.JitsiMeetJS) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://8x8.vc/libs/lib-jitsi-meet.min.js";
    script.async = true;
    script.onload = () => window.JitsiMeetJS ? resolve() : reject(new Error("lib-jitsi-meet ble ikke initialisert."));
    script.onerror = () => reject(new Error("Kunne ikke laste lib-jitsi-meet fra 8x8."));
    document.head.append(script);
  });
}

function prepareAudioGraph() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Nettleseren støtter ikke Web Audio API.");

  // Create and resume AudioContext immediately inside the user's Join click.
  const context = new AudioContextClass();
  const resumePromise = context.resume();
  const mixDestination = context.createMediaStreamDestination();
  const pianoOutput = context.createGain();
  pianoOutput.gain.value = 0.88;
  pianoOutput.connect(mixDestination);
  pianoOutput.connect(context.destination);

  const microphoneGain = context.createGain();
  microphoneGain.gain.value = 0;
  microphoneGain.connect(mixDestination);

  state.audioContext = context;
  state.mixDestination = mixDestination;
  state.pianoOutput = pianoOutput;
  state.microphoneGain = microphoneGain;

  return resumePromise.then(async () => {
    if (state.microphoneEnabled) await connectMicrophone();
  });
}

function createMixedAudioTrack() {
  const tracks = window.JitsiMeetJS.createLocalTracksFromMediaStreams([{
    mediaType: "audio",
    sourceType: "piano-mix",
    stream: state.mixDestination.stream
  }]);
  if (!tracks?.length) throw new Error("Kunne ikke opprette lydsporet for piano og mikrofon.");
  state.mixedAudioTrack = tracks[0];
  return state.mixedAudioTrack;
}

async function connectMicrophone() {
  if (state.microphoneSource) {
    state.microphoneGain.gain.setTargetAtTime(1, state.audioContext.currentTime, 0.025);
    return;
  }
  const deviceId = $("native-microphone-device")?.value || $("prejoin-microphone").value;
  const constraints = {
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    },
    video: false
  };
  state.microphoneStream = await navigator.mediaDevices.getUserMedia(constraints);
  state.microphoneSource = state.audioContext.createMediaStreamSource(state.microphoneStream);
  state.microphoneSource.connect(state.microphoneGain);
  state.microphoneGain.gain.setTargetAtTime(1, state.audioContext.currentTime, 0.04);
}

async function switchMicrophoneDevice(deviceId) {
  if (!state.connected || !state.audioContext || !state.microphoneGain || !deviceId) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false
  });
  const nextSource = state.audioContext.createMediaStreamSource(stream);
  nextSource.connect(state.microphoneGain);
  const previousSource = state.microphoneSource;
  const previousStream = state.microphoneStream;
  state.microphoneSource = nextSource;
  state.microphoneStream = stream;
  try { previousSource?.disconnect(); } catch {}
  previousStream?.getTracks().forEach((track) => track.stop());
  state.microphoneGain.gain.setTargetAtTime(state.microphoneEnabled ? 1 : 0, state.audioContext.currentTime, 0.025);
  setStatus("Mikrofonen er byttet.");
}

async function switchCameraDevice(deviceId) {
  if (!state.connected || !deviceId) return;
  const nextTracks = await window.JitsiMeetJS.createLocalTracks({
    devices: ["video"], cameraDeviceId: deviceId, resolution: "720"
  });
  const nextTrack = nextTracks?.[0];
  if (!nextTrack) throw new Error("Kunne ikke opprette kameraet.");
  const previousTrack = state.videoTracks[0] || null;
  try {
    if (previousTrack) {
      await state.conference.replaceTrack(previousTrack, nextTrack);
      state.videoTracks = [nextTrack];
      state.localTracks = state.localTracks.filter((track) => track !== previousTrack);
      state.localTracks.push(nextTrack);
      await previousTrack.dispose();
    } else {
      await state.conference.addTrack(nextTrack);
      state.videoTracks = [nextTrack];
      state.localTracks.push(nextTrack);
    }
    state.cameraEnabled = true;
    syncCallControls();
    setStatus("Kameraet er byttet.");
  } catch (error) {
    await nextTrack.dispose?.();
    throw error;
  }
}

async function enableMicrophone(enabled) {
  if (!state.audioContext || !state.microphoneGain || !state.mixedAudioTrack) {
    throw new Error("Lydforbindelsen er ikke klar ennå. Prøv igjen om et øyeblikk.");
  }

  if (state.audioContext.state === "suspended") {
    await state.audioContext.resume();
  }

  if (enabled) {
    await connectMicrophone();
    state.microphoneStream?.getAudioTracks().forEach((track) => {
      track.enabled = true;
    });
    state.microphoneGain.gain.setTargetAtTime(1, state.audioContext.currentTime, 0.04);
  } else {
    state.microphoneGain.gain.setTargetAtTime(0, state.audioContext.currentTime, 0.025);
  }

  state.microphoneEnabled = enabled;
  syncCallControls();
  setStatus(enabled ? "Mikrofonen er slått på." : "Mikrofonen er slått av.");
}

function createVideoTile(participantId, isLocal, displayName) {
  const key = isLocal ? "local" : String(participantId || "remote");
  if (state.tiles.has(key)) return state.tiles.get(key);
  const tile = document.createElement("article");
  const localRole = state.roomData?.role === "student" ? "student" : "teacher";
  const tileRole = isLocal ? localRole : (localRole === "teacher" ? "student" : "teacher");
  tile.className = [
    "native-video-tile",
    isLocal ? "is-local" : "",
    tileRole === "teacher" ? "is-teacher" : "is-student"
  ].filter(Boolean).join(" ");
  const video = document.createElement("video");
  video.autoplay = true;
  video.playsInline = true;
  video.muted = isLocal;
  video.setAttribute("aria-label", isLocal ? "Din kameravisning" : "Kameravisning fra deltaker");
  const label = document.createElement("span");
  label.className = "native-video-label";
  label.textContent = displayName || (isLocal ? state.roomData.display_name : "Deltaker");
  tile.append(video, label);
  $("meeting-grid").append(tile);
  state.tiles.set(key, { tile, video, label });
  $("meeting-grid").hidden = false;
  return state.tiles.get(key);
}

function participantName(participantId) {
  const participant = state.conference?.getParticipantById?.(participantId);
  return participant?.getDisplayName?.() || "Deltaker";
}

function handleTrackAdded(track) {
  if (track.getType() === "video") {
    const isLocal = track.isLocal();
    const id = isLocal ? "local" : track.getParticipantId();
    const displayName = isLocal ? state.roomData.display_name : participantName(id);
    const tile = createVideoTile(id, isLocal, displayName);
    const existing = tile.video.dataset.trackId;
    if (existing && existing !== track.getId()) {
      const oldTrack = document.getElementById(`native-track-${existing}`);
      oldTrack?.remove();
    }
    tile.video.id = `native-track-${track.getId()}`;
    tile.video.dataset.trackId = track.getId();
    track.attach(tile.video);
    tile.tile.classList.remove("is-audio-only");
  } else if (track.getType() === "audio" && !track.isLocal()) {
    const audio = document.createElement("audio");
    audio.id = `native-track-${track.getId()}`;
    audio.autoplay = true;
    audio.playsInline = true;
    audio.dataset.participantId = track.getParticipantId();
    $("native-audio-host").append(audio);
    track.attach(audio);
    audio.play?.().catch(() => {
      setStatus("Trykk på siden for å aktivere lyd fra den andre deltakeren.");
    });
    const tile = createVideoTile(track.getParticipantId(), false, participantName(track.getParticipantId()));
    tile.tile.classList.add("is-audio-only");
  }
}

function handleTrackRemoved(track) {
  const trackId = track.getId();
  const node = document.getElementById(`native-track-${trackId}`);
  if (node) {
    try { track.detach(node); } catch { /* Track may already be detached. */ }
    node.remove();
  }
  if (track.getType() === "video") {
    const key = track.isLocal() ? "local" : String(track.getParticipantId());
    const tile = state.tiles.get(key);
    tile?.tile.remove();
    state.tiles.delete(key);
  }
}

function registerConferenceEvents(conference) {
  const events = window.JitsiMeetJS.events.conference;
  conference.on(events.TRACK_ADDED, handleTrackAdded);
  conference.on(events.TRACK_REMOVED, handleTrackRemoved);
  conference.on(events.CONFERENCE_JOINED, async () => {
    state.connected = true;
    if (state.roomData?.role === "teacher") state.teacherPresent = true;
    syncWorkspaceModeControls();
    $("lesson-prejoin").hidden = true;
    $("lesson-room-placeholder").hidden = true;
    const videoStage = document.querySelector(".video-stage");
    if (videoStage) videoStage.hidden = false;
    $("meeting-grid").hidden = false;
    $("native-call-controls").hidden = false;
    setWorkspaceLayout("video-notes", false);
    state.joining = false;
    syncCallControls();
    await refreshDevices().catch(() => {});
    setStatus("Du er tilkoblet det private undervisningsrommet.");

    try {
      state.studioTools = await initializeLessonStudioTools({
        lessonId,
        roomData: state.roomData,
        initialLayout: $("jitsi-container")?.dataset.layout || "video-notes",
        audioContext: state.audioContext,
        pianoDestination: state.pianoOutput,
        pianoAudioViaMeeting: true
      });
      syncWorkspaceModeControls();
    } catch (error) {
      console.error("Lesson workspace tools failed", { message: error?.message || "Unknown error" });
      $("studio-sync-status").textContent = "VERKTØY UTILGJENGELIGE";
      $("studio-sync-status").dataset.state = "error";
    }
  });
  conference.on(events.CONFERENCE_LEFT, () => {
    state.connected = false;
    state.teacherPresent = false;
    syncWorkspaceModeControls();
    const videoStage = document.querySelector(".video-stage");
    if (videoStage) videoStage.hidden = false;
    $("lesson-studio-workspace").hidden = true;
    $("lesson-workspace-frame")?.removeAttribute("data-layout");
    $("lesson-workspace-frame")?.classList.remove("workspace-layout-no-video");
    $("jitsi-container")?.removeAttribute("data-layout");
    closeWorkspaceLayoutMenu();
    setStatus("Du har forlatt videorommet. Timen er fortsatt planlagt.");
    $("native-call-controls").hidden = true;
    $("meeting-grid").hidden = true;
  });
  conference.on(events.USER_JOINED, (id) => {
    createVideoTile(id, false, participantName(id));
    setStatus("En deltaker ble med i undervisningsrommet.");
  });
  conference.on(events.USER_LEFT, (id) => {
    const tile = state.tiles.get(String(id));
    tile?.tile.remove();
    state.tiles.delete(String(id));
  });
}

async function createCameraTracks(force = false) {
  if (!state.cameraEnabled && !force) return [];
  const cameraDeviceId = $("native-camera-device")?.value || $("prejoin-camera").value || undefined;
  const tracks = await window.JitsiMeetJS.createLocalTracks({
    devices: ["video"],
    ...(cameraDeviceId ? { cameraDeviceId } : {}),
    resolution: "720"
  });
  if (!tracks?.length) throw new Error("Kameraet opprettet ingen videostrøm.");
  return tracks;
}

async function joinMeeting() {
  if (state.joining || !state.roomData) return;
  state.joining = true;
  $("prejoin-join").disabled = true;
  $("prejoin-join").querySelector("span").textContent = "Kobler til det private rommet …";
  setStatus("Oppretter sikker video- og lydforbindelse …");
  stopPreview();

  try {
    const audioGraphReady = prepareAudioGraph();
    await loadJitsiLibrary();
    window.JitsiMeetJS.init({ enableAnalyticsLogging: false });
    await audioGraphReady;

    const audioTrack = createMixedAudioTrack();
    const cameraTracks = await createCameraTracks();
    state.videoTracks = cameraTracks;
    state.localTracks = [...cameraTracks, audioTrack];

    const roomName = String(state.roomData.room_name || "").split("/").pop();
    if (!roomName || !state.roomData.app_id || !state.roomData.jwt) {
      throw new Error("Møteinformasjonen er ufullstendig.");
    }

    const conference = await window.JitsiMeetJS.joinConference(
      roomName,
      state.roomData.app_id,
      state.roomData.jwt,
      { tracks: state.localTracks }
    );
    state.conference = conference;
    registerConferenceEvents(conference);

    // The conference join runs asynchronously after joinConference resolves.
    setStatus("Forbinder video, mikrofon og pianolyd …");
  } catch (error) {
    console.error("Native Jitsi room failed", {
      name: error?.name || null,
      message: error?.message || "Unknown error"
    });
    if (state.conference) {
      try { await state.conference.dispose(); } catch { /* Continue releasing local resources. */ }
      state.conference = null;
      clearLocalTrackReferences();
    } else {
      disposeLocalTracks();
    }
    cleanupAudioGraph();
    showError(error?.message || "Kunne ikke koble til videorommet.");
    state.joining = false;
    $("prejoin-join").disabled = false;
    $("prejoin-join").querySelector("span").textContent = "Prøv å koble til igjen";
  }
}

async function leaveMeeting() {
  try {
    state.studioTools?.destroy?.();
    state.studioTools = null;
    if (state.conference) {
      await state.conference.dispose();
      state.conference = null;
      clearLocalTrackReferences();
    } else {
      disposeLocalTracks();
    }
  } catch (error) {
    console.warn("Error while leaving native room", { message: error?.message || "Unknown error" });
  } finally {
    cleanupAudioGraph();
    state.conference = null;
    state.connected = false;
    state.teacherPresent = false;
    syncWorkspaceModeControls();
    setStatus("Du har forlatt videorommet. Timen er fortsatt planlagt.");
    $("native-call-controls").hidden = true;
    $("meeting-grid").hidden = true;
  }
}

function clearLocalTrackReferences() {
  state.localTracks = [];
  state.videoTracks = [];
  state.mixedAudioTrack = null;
}

function disposeLocalTracks() {
  for (const track of state.localTracks) {
    try { track.dispose?.(); } catch { /* Track may already be disposed. */ }
  }
  state.localTracks = [];
  state.videoTracks = [];
  state.mixedAudioTrack = null;
}

function cleanupAudioGraph() {
  state.microphoneStream?.getTracks().forEach((track) => track.stop());
  state.mixDestination?.stream?.getTracks?.().forEach((track) => track.stop());
  state.audioContext?.close?.().catch(() => {});
  state.microphoneStream = null;
  state.microphoneSource = null;
  state.microphoneGain = null;
  state.mixDestination = null;
  state.pianoOutput = null;
  state.audioContext = null;
}

async function startLessonRoom() {
  if (!lessonId) {
    showError("Åpne et planlagt undervisningsrom fra kalenderen.");
    return;
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData?.session?.user) {
    window.location.replace("./index.html");
    return;
  }

  setStatus("Kontrollerer tilgangen til undervisningstimen …");
  const { data, error } = await supabase.functions.invoke("create-lesson-room-token", {
    body: { lesson_id: lessonId }
  });
  if (error || !data?.jwt || !data?.app_id || !data?.room_name) {
    let message = data?.error || error?.message || "Kunne ikke opprette en sikker videoforbindelse.";
    if (error?.context instanceof Response) {
      try {
        const payload = await error.context.clone().json();
        message = payload?.error || message;
      } catch { /* Keep the safe fallback. */ }
    }
    throw new Error(message);
  }

  const homeRoute = getRoleDashboardPath(data.role);
  if (!homeRoute) {
    throw new Error("Could not verify whether this lesson belongs to a teacher or student account.");
  }

  state.roomData = data;
  for (const linkId of ["lessonHomeLink", "lessonExitLink"]) {
    const link = $(linkId);
    if (!link) continue;
    link.href = homeRoute;
    link.removeAttribute("aria-disabled");
    link.dataset.roleReady = "true";
    link.setAttribute("aria-label", data.role === "teacher"
      ? "Gå tilbake til lærerens oversikt"
      : "Gå tilbake til elevens oversikt");
  }

  if ($("lesson-session-detail")) {
    const duration = Number(data.duration_minutes);
    $("lesson-session-detail").textContent = duration > 0
      ? `${data.subject || "Undervisning"} · ${duration} MIN`
      : (data.subject || "Privat undervisning");
  }
  $("prejoin-name").value = data.display_name || "";
  $("lesson-prejoin").hidden = false;
  $("lesson-room-placeholder").hidden = true;
  $("prejoin-join").disabled = false;
  setStatus("Tilgang godkjent. Kontroller kamera og mikrofon før du går inn.");
  await refreshDevices().catch(() => {});
}

$("prejoin-camera-toggle").addEventListener("click", async () => {
  state.cameraEnabled = !state.cameraEnabled;
  syncPrejoinControls();
  await updatePreview();
});
$("prejoin-mic-toggle").addEventListener("click", async () => {
  state.microphoneEnabled = !state.microphoneEnabled;
  syncPrejoinControls();
  await updatePreview();
});
$("prejoin-camera").addEventListener("change", () => { if (state.cameraEnabled) updatePreview(); });
$("prejoin-microphone").addEventListener("change", () => { if (state.microphoneEnabled) updatePreview(); });
$("prejoin-join").addEventListener("click", joinMeeting);

$("native-mic-toggle").addEventListener("click", async () => {
  const button = $("native-mic-toggle");
  if (button.disabled || !state.connected) return;
  button.disabled = true;
  try {
    await enableMicrophone(!state.microphoneEnabled);
  } catch (error) {
    console.error("Microphone toggle failed", { name: error?.name, message: error?.message });
    setStatus(error?.name === "NotAllowedError"
      ? "Nettleseren blokkerte mikrofontilgang. Kontroller tillatelsene."
      : (error?.message || "Kunne ikke endre mikrofoninnstillingen."), true);
  } finally {
    button.disabled = false;
  }
});
$("native-camera-toggle").addEventListener("click", async () => {
  const button = $("native-camera-toggle");
  if (button.disabled || !state.connected || !state.conference) return;
  button.disabled = true;
  try {
    if (state.cameraEnabled) {
      for (const track of state.videoTracks) await track.mute();
      state.cameraEnabled = false;
      setStatus("Kameraet er slått av.");
    } else {
      if (!state.videoTracks.length) {
        const tracks = await createCameraTracks(true);
        for (const track of tracks) {
          await state.conference.addTrack(track);
          state.videoTracks.push(track);
          state.localTracks.push(track);
        }
      } else {
        for (const track of state.videoTracks) await track.unmute();
      }
      state.cameraEnabled = true;
      setStatus("Kameraet er slått på.");
    }
    syncCallControls();
  } catch (error) {
    console.error("Camera toggle failed", { name: error?.name, message: error?.message });
    setStatus(error?.name === "NotAllowedError"
      ? "Nettleseren blokkerte kameratilgang. Kontroller tillatelsene."
      : (error?.message || "Kunne ikke endre kamerainnstillingen."), true);
  } finally {
    button.disabled = false;
  }
});
$("native-camera-device").addEventListener("change", async (event) => {
  try {
    if (state.cameraEnabled) await switchCameraDevice(event.target.value);
    else setStatus("Valgt kamera brukes neste gang kameraet slås på.");
  } catch (error) {
    setStatus("Kunne ikke bytte kamera. Kontroller at enheten er tilgjengelig.", true);
    await refreshDevices().catch(() => {});
  }
});
$("native-microphone-device").addEventListener("change", async (event) => {
  try {
    if (state.microphoneEnabled) await switchMicrophoneDevice(event.target.value);
    else setStatus("Valgt mikrofon brukes neste gang mikrofonen slås på.");
  } catch (error) {
    setStatus("Kunne ikke bytte mikrofon. Kontroller at enheten er tilgjengelig.", true);
    await refreshDevices().catch(() => {});
  }
});
navigator.mediaDevices?.addEventListener?.("devicechange", () => refreshDevices().catch(() => {}));
$("native-leave").addEventListener("click", leaveMeeting);

window.addEventListener("pagehide", () => {
  state.disposed = true;
  state.studioTools?.destroy?.();
  if (state.conference) state.conference.dispose?.();
  else disposeLocalTracks();
  cleanupAudioGraph();
}, { once: true });

lessonInitializationPromise = startLessonRoom().catch((error) => {
  console.error("Native lesson initialization failed", { message: error?.message || "Unknown error" });
  showError(error?.message || "Kunne ikke klargjøre undervisningsrommet.");
  return null;
});
