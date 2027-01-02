import { supabase } from "./core/supabase-client.js";
import { initializeLessonStudioTools } from "./lesson-studio-tools.js?v=20270102-room-materials-fix1";

import { createFairTimeSession, createFairTimeDisplayClock, createFairTimeFinalizer, formatFairTime } from "./core/fair-time.js?v=20261219-fair-final1";
import { createLessonSessionClock, formatLessonElapsed } from "./core/lesson-session-clock.js?v=20261217-lesson-finish1";
import { syncVideoTrackState } from "./core/video-track-state.js?v=20261220-camera-mute1";
import { LESSON_AUDIO_MIX, LESSON_AUDIO_CONTEXT_LATENCY_HINT_SECONDS, LESSON_AUDIO_JITTER_BUFFER_TARGET_MS, LESSON_AUDIO_MAX_BITRATE_BPS, applyLessonAudioJitterBufferTarget, applyLessonAudioSenderBitrateLimit, clampRoomVolume, collectLessonAudioRuntimeDiagnostics, createLessonMicrophoneConstraints, createLessonPlaybackEchoController, setMusicContentHint, readLessonAudioPreferences, writeLessonAudioPreferences } from "./core/lesson-audio.js?v=20270102-voice-latency6";

const lessonId = new URLSearchParams(window.location.search).get("lesson_id");
// The optional URL value preselects the profile; users can still choose before joining.
const ROOM_AUDIO_MODE = new URLSearchParams(window.location.search).get("audio_mode") === "separate"
  ? "separate"
  : "mixed";
const $ = (id) => document.getElementById(id);

import { WORKSPACE_LAYOUTS, WORKSPACE_MODE_LAYOUTS, applyWorkspacePreset, bindWorkspaceLayoutMenu, bindRoomDeviceMenu } from "./core/workspace-layout.js?v=20270101-materials-room1";

let unbindRoomAudioControls = () => {};

const state = {
  roomData: null,
  audioMode: ROOM_AUDIO_MODE,
  remotePianoAudioViaMeeting: null,
  conference: null,
  localTracks: [],
  videoTracks: [],
  mixedAudioTrack: null,
  userId: null,
  audioContext: null,
  mixDestination: null,
  pianoOutput: null,
  pianoSendGain: null,
  pianoMonitorGain: null,
  remotePianoGain: null,
  microphoneStream: null,
  microphoneSource: null,
  microphoneGain: null,
  playbackEchoController: null,
  directMicrophoneTrack: false,
  microphoneVolume: LESSON_AUDIO_MIX.microphone,
  pianoVolume: LESSON_AUDIO_MIX.piano,
  remotePianoVolume: 1,
  remoteAudioVolume: 1,
  audioStatsTimer: 0,
  audioStatsInFlight: false,
  cameraEnabled: false,
  microphoneEnabled: false,
  previewStream: null,
  studioTools: null,
  fairTime: null,
  fairTimeFinalizer: null,
  fairTimeFinalizationPromise: null,
  lessonStatusChannel: null,
  hasJoinedRoom: false,
  lessonCompleted: false,
  completingLesson: false,
  remoteParticipantPresent: false,
  remoteUserLeftTimer: 0,
  connected: false,
  teacherPresent: false,
  joining: false,
  leaving: false,
  disposed: false,
  tiles: new Map(),
  remoteAudioTracks: new Map(),
  remoteAudioLatencyDetails: new Map(),
  audioStatsPrevious: new Map()
};

function getSupportedLessonMicrophoneConstraints() {
  try {
    return navigator.mediaDevices?.getSupportedConstraints?.() || {};
  } catch {
    return {};
  }
}

function getLessonMicrophoneLatencyConstraints() {
  return getSupportedLessonMicrophoneConstraints().latency === true
    ? { latency: { ideal: 0.01 } }
    : {};
}

let lessonInitializationPromise = null;
const playbackEchoController = createLessonPlaybackEchoController({
  getTrack: () => state.microphoneStream?.getAudioTracks?.()[0] || null,
  getAudioMode: () => state.audioMode,
  getAdditionalConstraints: () => getLessonMicrophoneLatencyConstraints(),
  getEchoCancellationMode: () => {
    const headphones = $("prejoin-audio-output")?.value === "headphones";
    if (headphones) return "remote-only";
    return state.audioMode === "separate" || playbackEchoController.isPlaybackActive()
      ? "all" : "remote-only";
  },
  onError: (error, mode) => console.warn("Could not update microphone echo cancellation", {
    requestedMode: mode,
    message: error?.message || "Unknown error"
  })
});
state.playbackEchoController = playbackEchoController;
window.addEventListener("lesson-local-playback-audio", event => {
  const detail = event.detail || {};
  if (typeof detail.sourceId !== "string" || !detail.sourceId.trim()) return;
  void playbackEchoController.setSource(detail.sourceId, detail.active === true);
});

const fairTimeDisplayClock=createFairTimeDisplayClock({onUpdate:result=>{
  const timer=$("room-fair-elapsed");
  if(timer){const value=formatFairTime(result.actual_ms)+" / "+formatFairTime(result.planned_ms);if(timer.textContent!==value)timer.textContent=value;}
}});
const sessionClock = createLessonSessionClock({onTick:(value)=>{
  const timer=$("room-session-elapsed");
  if(timer&&timer.textContent!==value)timer.textContent=value;
}});
document.addEventListener("visibilitychange",()=>{if(sessionClock.running)sessionClock.refresh();});

function updateRoomAudioModeLabels() {
  const language = (document.documentElement.lang || "no").split("-")[0];
  const copy = {
    no: { ownPiano: "Mitt piano", studentPiano: "Elevens piano", teacherPiano: "Lærerens piano", teacherVoice: "Lærerens stemme", studentVoice: "Elevens stemme", otherAudio: "Lyd fra den andre deltakeren", ownDescription: "Juster hvor høyt du hører ditt eget piano.", remoteDescription: "Juster volumet på den andre deltakerens separate piano.", remotePianoDescription: "Juster volumet på det separate pianoet du mottar.", remotePianoDescription: "Juster volumet på det separate pianoet du mottar." },
    uk: { ownPiano: "Моє піаніно", studentPiano: "Піаніно учня", teacherPiano: "Піаніно викладача", teacherVoice: "Голос викладача", studentVoice: "Голос учня", otherAudio: "Аудіо іншого учасника", ownDescription: "Налаштуйте гучність власного піаніно.", remoteDescription: "Налаштуйте гучність окремого піаніно іншого учасника.", remotePianoDescription: "Налаштуйте гучність окремого піаніно, яке ви отримуєте." },
    ru: { ownPiano: "Моё пианино", studentPiano: "Пианино ученика", teacherPiano: "Пианино преподавателя", teacherVoice: "Голос преподавателя", studentVoice: "Голос ученика", otherAudio: "Аудио другого участника", ownDescription: "Настройте громкость собственного пианино.", remoteDescription: "Настройте громкость отдельного пианино другого участника.", remotePianoDescription: "Настройте громкость отдельного получаемого пианино." },
    en: { ownPiano: "My piano", studentPiano: "Student's piano", teacherPiano: "Teacher's piano", teacherVoice: "Teacher's voice", studentVoice: "Student's voice", otherAudio: "Other participant's audio", ownDescription: "Adjust how loudly you hear your own piano.", remoteDescription: "Adjust the other participant's separate piano volume.", remotePianoDescription: "Adjust the separate piano audio you receive." }
  }[language] || {
    ownPiano: "Mitt piano", studentPiano: "Elevens piano", teacherPiano: "Lærerens piano", teacherVoice: "Lærerens stemme", studentVoice: "Elevens stemme", otherAudio: "Lyd fra den andre deltakeren", ownDescription: "Juster hvor høyt du hører ditt eget piano.", remoteDescription: "Juster volumet på den andre deltakerens separate piano."
  };
  const role = state.roomData?.role;
  const remotePianoIsSeparate = state.remotePianoAudioViaMeeting === false;
  const pianoLabel = $("room-piano-volume-label");
  const voiceLabel = $("room-remote-volume-label");
  const pianoDescription = $("room-piano-volume-description");
  const remotePianoControl = $("room-remote-piano-volume")?.closest(".room-volume-control");
  const remotePianoLabel = $("room-remote-piano-volume-label");
  const remoteAudioDescription = $("room-remote-volume-description");
  const remotePianoDescription = $("room-remote-piano-volume-description");
  if (pianoLabel) pianoLabel.textContent = copy.ownPiano;
  if (pianoDescription) pianoDescription.textContent = copy.ownDescription;
  if (remotePianoLabel) {
    remotePianoLabel.textContent = role === "student" ? copy.teacherPiano : copy.studentPiano;
  }
  if (remotePianoControl) remotePianoControl.hidden = !remotePianoIsSeparate;
  if (remotePianoDescription) remotePianoDescription.textContent = copy.remotePianoDescription;
  if (voiceLabel) {
    voiceLabel.textContent = remotePianoIsSeparate
      ? (role === "student" ? copy.teacherVoice : copy.studentVoice)
      : copy.otherAudio;
  }
  if (remoteAudioDescription) {
    remoteAudioDescription.textContent = remotePianoIsSeparate
      ? (language === "uk" ? "Голос іншого учасника через Jitsi." : language === "ru" ? "Голос другого участника через Jitsi." : language === "en" ? "The other participant's voice over Jitsi." : "Den andre deltakerens stemme via Jitsi.")
      : (language === "uk" ? "Голос і піаніно, якщо інший учасник використовує стандартний режим." : language === "ru" ? "Голос и пианино, если другой участник использует стандартный режим." : language === "en" ? "Voice and piano when the other participant uses Standard mode." : "Stemme og piano hvis den andre deltakeren bruker standardmodus.");
  }
}

function updateAudioProfileLabels() {
  const language = (document.documentElement.lang || "no").split("-")[0];
  const copy = {
    no: { label: "Lydprofil", standard: "Standard", professional: "Professional Audio Mode", output: "Lydutgang", speakers: "Høyttalere", headphones: "Hodetelefoner (lavest forsinkelse)", hint: "Professional sender mikrofonen direkte utenom Web Audio-miksen. Pianoet sendes separat som MIDI. Velg hodetelefoner for lavere forsinkelse og for å unngå at lokal musikk kommer inn i mikrofonen." },
    uk: { label: "Аудіопрофіль", standard: "Стандартний", professional: "Professional Audio Mode", output: "Виведення звуку", speakers: "Динаміки", headphones: "Навушники (мінімальна затримка)", hint: "Professional передає мікрофон напряму, оминаючи аудіомікшер Web Audio. Піаніно передається окремо через MIDI. Обери навушники для меншої затримки й щоб мінусовка не потрапляла в мікрофон." },
    ru: { label: "Аудиопрофиль", standard: "Стандартный", professional: "Professional Audio Mode", output: "Вывод звука", speakers: "Динамики", headphones: "Наушники (минимальная задержка)", hint: "Professional передаёт микрофон напрямую, минуя аудиомикшер Web Audio. Пианино передаётся отдельно через MIDI. Выберите наушники для меньшей задержки и чтобы минусовка не попадала в микрофон." },
    en: { label: "Audio profile", standard: "Standard", professional: "Professional Audio Mode", output: "Audio output", speakers: "Speakers", headphones: "Headphones (lowest latency)", hint: "Professional sends the microphone directly, bypassing the Web Audio mixer. Piano is sent separately as MIDI. Choose headphones for lower latency and to prevent local backing audio from leaking into the microphone." }
  }[language] || {
    label: "Lydprofil", standard: "Standard", professional: "Professional Audio Mode", output: "Lydutgang", speakers: "Høyttalere", headphones: "Hodetelefoner (lavest forsinkelse)", hint: "Professional sender mikrofonen direkte utenom Web Audio-miksen. Pianoet sendes separat som MIDI. Velg hodetelefoner for lavere forsinkelse og for å unngå at lokal musikk kommer inn i mikrofonen."
  };
  const label = $("prejoin-audio-mode-label");
  const select = $("prejoin-audio-mode");
  const hint = $("prejoin-audio-mode-hint");
  const diagnosticsTitle = $("room-audio-diagnostics-title");
  const outputLabel = $("prejoin-audio-output-label");
  const outputSelect = $("prejoin-audio-output");
  const microphoneVolumeInput = $("room-microphone-volume");
  const microphoneVolumeDescription = $("room-microphone-volume-description");
  const standard = select?.querySelector('option[value="mixed"]');
  const professional = select?.querySelector('option[value="separate"]');
  if (label) label.textContent = copy.label;
  if (standard) standard.textContent = copy.standard;
  if (professional) professional.textContent = copy.professional;
  if (hint) hint.textContent = copy.hint;
  if (outputLabel) outputLabel.textContent = copy.output;
  if (outputSelect?.options?.length >= 2) {
    outputSelect.options[0].textContent = copy.speakers;
    outputSelect.options[1].textContent = copy.headphones;
  }
  const directMicrophone = state.audioMode === "separate";
  if (microphoneVolumeInput) microphoneVolumeInput.disabled = directMicrophone;
  if (microphoneVolumeDescription && directMicrophone) {
    microphoneVolumeDescription.textContent = ({
      no: "Direkte mikrofonbane: bruk mikrofonens inngangsnivå i systeminnstillingene. Hodetelefoner anbefales.",
      uk: "Прямий канал мікрофона: регулюй вхідний рівень у системних налаштуваннях. Рекомендовано навушники.",
      ru: "Прямой канал микрофона: настройте входной уровень в системе. Рекомендуются наушники.",
      en: "Direct microphone path: adjust input level in system settings. Headphones are recommended."
    })[language] || "Direct microphone path: adjust input level in system settings. Headphones are recommended.";
  } else if (microphoneVolumeDescription) {
    microphoneVolumeDescription.textContent = ({
      no: "Hvor høyt den andre deltakeren hører stemmen din.",
      uk: "Наскільки голосно інший учасник чує твій голос.",
      ru: "Насколько громко другой участник слышит ваш голос.",
      en: "How loudly the other participant hears your voice."
    })[language] || "How loudly the other participant hears your voice.";
  }
  if (diagnosticsTitle) diagnosticsTitle.textContent = ({
    no: "Lydforsinkelse",
    uk: "Затримка аудіо",
    ru: "Задержка аудио",
    en: "Audio latency"
  })[language] || "Lydforsinkelse";
}


function roomTranslate(source) {
  return window.classroomTranslateText?.(source) || source;
}

function syncLessonCompletionControls() {
  const teacherCanComplete = state.roomData?.role === "teacher" && !state.lessonCompleted;
  const liveButton = $("lesson-complete-live");
  const endedButton = $("lesson-complete-ended");
  if (liveButton) {
    liveButton.hidden = !(teacherCanComplete && state.connected);
    liveButton.disabled = state.completingLesson;
    liveButton.setAttribute("aria-busy", String(state.completingLesson));
  }
  if (endedButton) {
    endedButton.hidden = !(teacherCanComplete && state.hasJoinedRoom && !state.connected);
    endedButton.disabled = state.completingLesson;
    endedButton.setAttribute("aria-busy", String(state.completingLesson));
  }
}

function setLessonCompletionStatus(message, status = "info") {
  const node = $("lesson-completion-status");
  if (!node) return;
  node.hidden = !message;
  node.textContent = message || "";
  node.dataset.state = status;
}

function lessonCompletionErrorText(error) {
  return [error?.message, error?.details, error?.hint, error?.code].filter(Boolean).join(" ");
}

function isRetryableLessonCompletionError(error) {
  return /PACKAGE_TIME_NOT_FINALIZED|FAIR_TIME_ROOM_STILL_ACTIVE/.test(lessonCompletionErrorText(error));
}

function lessonCompletionErrorMessage(error) {
  const detail = lessonCompletionErrorText(error);
  if (detail.includes("LESSON_NOT_STARTED_YET")) {
    return "Timen kan først registreres som gjennomført fra det planlagte starttidspunktet.";
  }
  if (detail.includes("PACKAGE_TIME_NOT_FINALIZED")) {
    return "Den bekreftede undervisningstiden er ikke klar ennå. Vent litt og prøv igjen.";
  }
  if (detail.includes("PACKAGE_TIME_NOT_VERIFIED") || detail.includes("FAIR_TIME_PHYSICAL_CONFIRMATION_REQUIRED")) {
    return "Undervisningstiden er ikke bekreftet av begge deltakerne. Pakkesaldoen er ikke endret.";
  }
  if (detail.includes("FAIR_TIME_ROOM_STILL_ACTIVE")) {
    return "En deltaker er fortsatt tilkoblet. Vent litt og prøv igjen.";
  }
  if (detail.includes("LESSON_NOT_SCHEDULED")) {
    return "Timen er allerede gjennomført eller avlyst.";
  }
  if (detail.includes("PACKAGE_NOT_ACTIVE_OR_PAID")) {
    return "Pakken er ikke aktiv eller betalingen er ikke registrert.";
  }
  if (detail.includes("PACKAGE_BALANCE_EMPTY")) {
    return "Pakken har ingen tilgjengelig tid igjen.";
  }
  return "Kunne ikke registrere timen. Prøv igjen.";
}

async function callExistingLessonCompletion() {
  const { data, error } = await supabase.rpc("complete_teacher_lesson", { p_lesson_id: lessonId });
  if (!error) return data;

  // A lost response can arrive after the database transaction committed.
  // Confirm the persisted status rather than risking a second accounting action.
  if (lessonCompletionErrorText(error).includes("LESSON_NOT_SCHEDULED")) {
    const { data: lesson, error: lookupError } = await supabase
      .from("lessons")
      .select("status")
      .eq("id", lessonId)
      .maybeSingle();
    if (!lookupError && lesson?.status === "completed") {
      return { lesson_id: lessonId, status: "completed", already_completed: true };
    }
  }
  throw error;
}

async function completeLessonFromRoom() {
  if (state.roomData?.role !== "teacher" || state.completingLesson || state.lessonCompleted || !lessonId) return;
  const confirmation = roomTranslate(
    "Vil du avslutte undervisningsrommet og registrere timen som gjennomført? Bekreftet undervisningstid og eventuell pakkesaldo behandles av den vanlige registreringen."
  );
  if (!window.confirm(confirmation)) return;

  state.completingLesson = true;
  syncLessonCompletionControls();
  setLessonCompletionStatus("Avslutter undervisningsrommet …", "pending");
  if (state.connected) {
    setStatus("Avslutter undervisningsrommet …");
    await leaveMeeting({ completionFlow: true });
  }

  try {
    let result;
    try {
      result = await callExistingLessonCompletion();
    } catch (error) {
      if (!isRetryableLessonCompletionError(error)) throw error;

      setLessonCompletionStatus("Bekrefter undervisningstiden før registrering …", "pending");
      const finalization = await startFairTimeFinalization({ maxWait: 45000, restart: true });
      if (!finalization?.finalized) {
        throw new Error("PACKAGE_TIME_NOT_FINALIZED");
      }
      result = await callExistingLessonCompletion();
    }

    state.lessonCompleted = true;
    state.fairTimeFinalizer?.stop();
    setLessonCompletionStatus("Timen er registrert som gjennomført.", "success");
    setStatus("Timen er registrert som gjennomført.");
    return result;
  } catch (error) {
    const message = lessonCompletionErrorMessage(error);
    setLessonCompletionStatus(message, "error");
    setStatus(message, true);
  } finally {
    state.completingLesson = false;
    syncLessonCompletionControls();
  }
}

function removeLessonStatusChannel() {
  if (!state.lessonStatusChannel) return;
  const channel = state.lessonStatusChannel;
  state.lessonStatusChannel = null;
  void supabase.removeChannel(channel);
}

function clearRemoteParticipantGraceTimer() {
  if (!state.remoteUserLeftTimer) return;
  window.clearTimeout(state.remoteUserLeftTimer);
  state.remoteUserLeftTimer = 0;
}

function watchLessonCompletion() {
  if (state.roomData?.role !== "student" || !lessonId || state.lessonStatusChannel) return;
  state.lessonStatusChannel = supabase
    .channel("lesson-completion:" + lessonId + ":" + state.userId)
    .on("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "lessons",
      filter: "id=eq." + lessonId
    }, payload => {
      if (payload?.new?.status !== "completed" || state.lessonCompleted || state.disposed) return;
      state.lessonCompleted = true;
      const message = "Læreren har avsluttet og registrert timen som gjennomført.";
      if (state.connected) {
        void leaveMeeting({ endMessage: message });
      } else {
        showLessonEnded(0, message);
        removeLessonStatusChannel();
      }
    })
    .subscribe(status => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Lesson completion status subscription unavailable", status);
      }
    });
}

function bindAudioProfileSelector() {
  const select = $("prejoin-audio-mode");
  if (!select) return;
  select.value = state.audioMode;
  select.addEventListener("change", () => {
    state.audioMode = select.value === "separate" ? "separate" : "mixed";
    updateAudioProfileLabels();
  });
  updateAudioProfileLabels();
}

async function updateProfessionalAudioDiagnostics() {
  const output = $("room-audio-diagnostics-status");
  if (!output || !state.connected || !state.conference || state.audioStatsInFlight) return;
  state.audioStatsInFlight = true;
  const language = (document.documentElement.lang || "no").split("-")[0];
  const copy = {
    no: { unavailable: "WebRTC-statistikk er ikke tilgjengelig i denne JaaS-økten.", packetsUnavailable: "Innkommende lydstatistikk ikke tilgjengelig", packetLoss: "pakketap", jitter: "jitter", jitterBuffer: "faktisk buffer", target: "mål", minimum: "minimum", rtt: "ICE RTT", mic: "mikrofon", capture: "mikrofonlatens", receiver: "mottaker", route: "rute", ice: "ICE", route: "rute", ice: "ICE" },
    uk: { unavailable: "Статистика WebRTC недоступна в цій сесії JaaS.", packetsUnavailable: "Статистика вхідного аудіо недоступна", packetLoss: "втрата пакетів", jitter: "джитер", jitterBuffer: "фактичний буфер", target: "ціль", minimum: "мінімум", rtt: "ICE RTT", mic: "мікрофон", capture: "затримка захоплення", receiver: "приймач", route: "маршрут", ice: "ICE" },
    ru: { unavailable: "Статистика WebRTC недоступна в этой сессии JaaS.", packetsUnavailable: "Статистика входящего аудио недоступна", packetLoss: "потеря пакетов", jitter: "джиттер", jitterBuffer: "фактический буфер", target: "цель", minimum: "минимум", rtt: "ICE RTT", mic: "микрофон", capture: "задержка захвата", receiver: "приёмник", route: "маршрут", ice: "ICE" },
    en: { unavailable: "WebRTC statistics are not exposed by this JaaS session.", packetsUnavailable: "Incoming audio packet statistics unavailable", packetLoss: "packet loss", jitter: "jitter", jitterBuffer: "actual buffer", target: "target", minimum: "minimum", rtt: "ICE RTT", mic: "microphone", capture: "capture latency", receiver: "receiver", route: "route", ice: "ICE" }
  }[language] || {
    unavailable: "WebRTC-statistikk er ikke tilgjengelig i denne JaaS-økten.", packetsUnavailable: "Innkommende lydstatistikk ikke tilgjengelig", packetLoss: "pakketap", jitter: "jitter", jitterBuffer: "faktisk buffer", target: "mål", minimum: "minimum", rtt: "ICE RTT", mic: "mikrofon", capture: "mikrofonlatens", graph: "lydgraf", receiver: "mottaker"
  };
  try {
    const activePeerConnection = state.conference.getActivePeerConnection?.();
    const peerConnection = activePeerConnection?.peerconnection || activePeerConnection;
    if (!peerConnection || typeof peerConnection.getStats !== "function") {
      output.textContent = copy.unavailable;
      return;
    }
    const report = await peerConnection.getStats();
    const rows = report && typeof report.values === "function" ? [...report.values()] : [];
    const activeAudioReceiver = peerConnection.getReceivers?.()
      .find(receiver => receiver?.track?.kind === "audio") || null;
    const runtimeDiagnostics = collectLessonAudioRuntimeDiagnostics({
      navigatorLike: navigator,
      audioContext: state.audioContext,
      microphoneTrack: state.microphoneStream?.getAudioTracks?.()[0] || null,
      receiver: activeAudioReceiver
    });
    const inboundAudio = rows.filter(item =>
      item?.type === "inbound-rtp" && (item.kind === "audio" || item.mediaType === "audio")
    );
    const totalReceived = inboundAudio.reduce((sum, item) => sum + (Number(item.packetsReceived) || 0), 0);
    const totalLost = inboundAudio.reduce((sum, item) => sum + Math.max(0, Number(item.packetsLost) || 0), 0);
    const jitterValues = inboundAudio.map(item => Number(item.jitter)).filter(Number.isFinite);
    const jitterMs = jitterValues.length ? Math.max(...jitterValues) * 1000 : null;
    // Use interval deltas so the displayed averages show the current buffer behavior,
    // not just a session-wide average that hides a recent change in target.
    const bufferWindow = { actualDelay: 0, targetDelay: 0, minimumDelay: 0, emitted: 0, hasTarget: false, hasMinimum: false };
    for (const item of inboundAudio) {
      const emitted = Number(item.jitterBufferEmittedCount) || 0;
      const actual = Number(item.jitterBufferDelay) || 0;
      const target = Number(item.jitterBufferTargetDelay) || 0;
      const minimum = Number(item.jitterBufferMinimumDelay) || 0;
      const previous = state.audioStatsPrevious.get(item.id);
      const reset = !previous || emitted < previous.emitted;
      bufferWindow.emitted += reset ? emitted : Math.max(0, emitted - previous.emitted);
      bufferWindow.actualDelay += reset ? actual : Math.max(0, actual - previous.actual);
      if (Number.isFinite(Number(item.jitterBufferTargetDelay))) {
        bufferWindow.hasTarget = true;
        bufferWindow.targetDelay += reset ? target : Math.max(0, target - previous.target);
      }
      if (Number.isFinite(Number(item.jitterBufferMinimumDelay))) {
        bufferWindow.hasMinimum = true;
        bufferWindow.minimumDelay += reset ? minimum : Math.max(0, minimum - previous.minimum);
      }
      state.audioStatsPrevious.set(item.id, { emitted, actual, target, minimum });
    }
    const jitterBufferMs = bufferWindow.emitted > 0
      ? bufferWindow.actualDelay / bufferWindow.emitted * 1000 : null;
    const jitterBufferTargetMs = bufferWindow.emitted > 0 && bufferWindow.hasTarget
      ? bufferWindow.targetDelay / bufferWindow.emitted * 1000 : null;
    const jitterBufferMinimumMs = bufferWindow.emitted > 0 && bufferWindow.hasMinimum
      ? bufferWindow.minimumDelay / bufferWindow.emitted * 1000 : null;
    const selectedPair = rows.find(item =>
      item?.type === "candidate-pair" && item.state === "succeeded" &&
      (item.selected === true || item.nominated === true)
    );
    const rttMs = Number.isFinite(Number(selectedPair?.currentRoundTripTime))
      ? Number(selectedPair.currentRoundTripTime) * 1000
      : null;
    const localCandidate = selectedPair?.localCandidateId ? report.get(selectedPair.localCandidateId) : null;
    const remoteCandidate = selectedPair?.remoteCandidateId ? report.get(selectedPair.remoteCandidateId) : null;
    const route = typeof state.conference.isP2PActive === "function"
      ? (state.conference.isP2PActive() ? "P2P" : "JVB") : "unknown";
    const candidatePath = [localCandidate?.candidateType, remoteCandidate?.candidateType]
      .filter(Boolean).join(" → ");
    const relayProtocol = localCandidate?.relayProtocol || remoteCandidate?.relayProtocol || null;
    const packetLossPct = totalReceived + totalLost > 0
      ? totalLost / (totalReceived + totalLost) * 100
      : null;

    const receiverDetails = [...state.remoteAudioLatencyDetails.values()].at(-1) || null;
    const microphoneTrack = state.microphoneStream?.getAudioTracks?.()[0] || null;
    const mic = runtimeDiagnostics.microphone;
    const audioGraph = runtimeDiagnostics.audioContext;
    const micParts = [];
    if (mic.sampleRate !== null) micParts.push(`${mic.sampleRate} Hz`);
    if (mic.channelCount !== null) micParts.push(`${mic.channelCount} ch`);
    if (mic.latencyMs !== null) micParts.push(`${copy.capture} ${mic.latencyMs} ms`);
    else micParts.push(`${copy.capture} ${mic.latencyConstraintSupported ? "not reported" : "unsupported"}`);
    if (mic.echoCancellation !== null) micParts.push(`EC ${String(mic.echoCancellation)}`);
    if (mic.noiseSuppression !== null) micParts.push(`NS ${mic.noiseSuppression ? "on" : "off"}`);
    if (mic.autoGainControl !== null) micParts.push(`AGC ${mic.autoGainControl ? "on" : "off"}`);
    const outgoingRoute = state.directMicrophoneTrack &&
      microphoneTrack?.id === state.mixedAudioTrack?.getTrack?.()?.id
      ? "direct microphone" : "Web Audio mix";
    const parts = [`Browser ${runtimeDiagnostics.browser}`, `Mic route ${outgoingRoute}`];
    const graphParts = [];
    if (audioGraph.state) graphParts.push(audioGraph.state);
    if (audioGraph.sampleRate !== null) graphParts.push(`${audioGraph.sampleRate} Hz`);
    if (audioGraph.latencyHint !== null) graphParts.push(`hint ${String(audioGraph.latencyHint)}`);
    if (audioGraph.baseLatencyMs !== null) graphParts.push(`base ${audioGraph.baseLatencyMs} ms`);
    if (audioGraph.outputLatencyMs !== null) graphParts.push(`output ${audioGraph.outputLatencyMs} ms`);
    if (graphParts.length) parts.push(`Web Audio (local graph) ${graphParts.join(" / ")}`);
    if (packetLossPct !== null) parts.push(`${copy.packetLoss} ${packetLossPct.toFixed(2)}%`);
    else parts.push(copy.packetsUnavailable);
    if (jitterMs !== null) parts.push(`${copy.jitter} ${jitterMs.toFixed(1)} ms`);
    if (jitterBufferMs !== null) {
      const extras = [];
      if (jitterBufferMinimumMs !== null) extras.push(`${copy.minimum} ${jitterBufferMinimumMs.toFixed(0)} ms`);
      if (jitterBufferTargetMs !== null) extras.push(`${copy.target} ${jitterBufferTargetMs.toFixed(0)} ms`);
      parts.push(`${copy.jitterBuffer} ${jitterBufferMs.toFixed(0)} ms${extras.length ? " (" + extras.join(", ") + ")" : ""}`);
    }
    if (receiverDetails) {
      const receiverValues = (receiverDetails.receivers || []).map(receiver => {
        const actual = Number.isFinite(receiver.actualTargetMs)
          ? `${Math.round(receiver.actualTargetMs)} ms` : "n/a";
        return `${receiver.applied ? "applied" : "not applied"} ${receiver.property}: ${actual}`;
      });
      parts.push(`${copy.receiver} ${receiverValues.join(", ") || (receiverDetails.applied ? "applied" : "not applied")}`);
    }
    if (rttMs !== null) parts.push(`${copy.rtt} ${Math.round(rttMs)} ms`);
    parts.push(`${copy.route} ${route}`);
    if (candidatePath) parts.push(`${copy.ice} ${candidatePath}${relayProtocol ? " / " + relayProtocol : ""}`);
    if (micParts.length) parts.push(`${copy.mic}: ${micParts.join(" · ")}`);
    output.textContent = parts.join(" | ");
  } catch (error) {
    output.textContent = ({
      no: "Kunne ikke hente WebRTC-lydstatistikk akkurat nå.",
      uk: "Не вдалося отримати статистику аудіо WebRTC.",
      ru: "Не удалось получить статистику аудио WebRTC.",
      en: "WebRTC audio diagnostics are temporarily unavailable."
    })[language] || "Kunne ikke hente WebRTC-lyдstatistikk akkurat nå.";
    console.warn("Professional Audio diagnostics failed", { message: error?.message || "Unknown error" });
  } finally {
    state.audioStatsInFlight = false;
  }
}
function updateMidiLatencyDisplay(detail = null) {
  const node = $("room-midi-latency");
  if (!node) return;
  node.hidden = state.audioMode !== "separate";
  if (state.audioMode !== "separate") return;
  const language = (document.documentElement.lang || "no").split("-")[0];
  const copy = {
    no: { label: "MIDI rundturstid", measuring: "måler …" },
    uk: { label: "Затримка MIDI (туди й назад)", measuring: "вимірювання …" },
    ru: { label: "Задержка MIDI (туда и обратно)", measuring: "измерение …" },
    en: { label: "MIDI round-trip", measuring: "measuring …" }
  }[language] || { label: "MIDI rundturstid", measuring: "måler …" };
  const value = Number(detail?.medianRttMs);
  node.textContent = Number.isFinite(value)
    ? `${copy.label}: ${Math.round(value)} ms RTT`
    : `${copy.label}: ${copy.measuring}`;
}

window.addEventListener("lesson-midi-latency", event => updateMidiLatencyDisplay(event.detail));
window.addEventListener("lesson-remote-audio-mode", event => {
  state.remotePianoAudioViaMeeting = event.detail?.pianoViaMeeting ?? null;
  updateRoomAudioModeLabels();
});
window.addEventListener("classroom-language-change", () => {
  updateRoomAudioModeLabels();
  updateAudioProfileLabels();
});
bindAudioProfileSelector();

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
  if (sessionClock.running || state.leaving) {
    await leaveMeeting();
    return;
  }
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
    Boolean(state.studioTools);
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
    layoutToggle.disabled = !enabled;
    layoutToggle.setAttribute("aria-disabled", String(layoutToggle.disabled));
  }
}

function closeWorkspaceLayoutMenu() {
  const menu = $("workspace-layout-menu");
  const toggle = $("workspace-layout-toggle");
  if (menu) menu.hidden = true;
  if (toggle) toggle.setAttribute("aria-expanded", "false");
}

function setWorkspaceLayout(layout, announce = true) {
  if (!applyWorkspacePreset(layout)) return false;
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

const unbindRoomDeviceMenu = bindRoomDeviceMenu();
const unbindWorkspaceLayoutMenu = bindWorkspaceLayoutMenu({
  canChange: canUseWorkspaceModes,
  onChange: layout => setWorkspaceLayout(layout, true)
});
syncWorkspaceModeControls();
// Controls are bound after CONFERENCE_JOINED for this participant.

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

function restoreRoomAudioPreferences(userId) {
  let storage = null;
  try { storage = window.localStorage; } catch { /* Storage may be blocked by browser policy. */ }
  const preferences = readLessonAudioPreferences(storage, userId, {
    microphone: LESSON_AUDIO_MIX.microphone,
    piano: LESSON_AUDIO_MIX.piano,
    remote: 1,
    remotePiano: 1
  });
  state.microphoneVolume = preferences.microphone;
  state.pianoVolume = preferences.piano;
  state.remotePianoVolume = preferences.remotePiano;
  state.remoteAudioVolume = preferences.remote;
}

function persistRoomAudioPreferences() {
  let storage = null;
  try { storage = window.localStorage; } catch { /* Storage may be blocked by browser policy. */ }
  writeLessonAudioPreferences(storage, state.userId, {
    microphone: state.microphoneVolume,
    piano: state.pianoVolume,
    remote: state.remoteAudioVolume,
    remotePiano: state.remotePianoVolume
  });
}

function setRoomGain(gainNode, value) {
  if (!gainNode?.gain) return;
  const volume = clampRoomVolume(value, 0);
  if (state.audioContext?.state === "running" && gainNode.gain.setTargetAtTime) {
    gainNode.gain.setTargetAtTime(volume, state.audioContext.currentTime, 0.035);
  } else {
    gainNode.gain.value = volume;
  }
}

function applyRemoteAudioVolume() {
  const volume = clampRoomVolume(state.remoteAudioVolume, 1);
  document.querySelectorAll("#native-audio-host audio[data-room-remote-audio]").forEach((audio) => {
    audio.volume = volume;
  });
}

function bindRoomAudioControls() {
  const bindings = [
    {
      input: "room-microphone-volume",
      output: "room-microphone-volume-value",
      read: () => state.microphoneVolume,
      write: value => {
        state.microphoneVolume = value;
        setRoomGain(state.microphoneGain, state.microphoneEnabled ? value : 0);
      }
    },
    {
      input: "room-piano-volume",
      output: "room-piano-volume-value",
      read: () => state.pianoVolume,
      write: value => {
        state.pianoVolume = value;
        setRoomGain(state.pianoMonitorGain, value);
      }
    },
    {
      input: "room-remote-piano-volume",
      output: "room-remote-piano-volume-value",
      read: () => state.remotePianoVolume,
      write: value => {
        state.remotePianoVolume = value;
        setRoomGain(state.remotePianoGain, value);
      }
    },
    {
      input: "room-remote-volume",
      output: "room-remote-volume-value",
      read: () => state.remoteAudioVolume,
      write: value => {
        state.remoteAudioVolume = value;
        applyRemoteAudioVolume();
      }
    }
  ];

  const cleanups = [];
  for (const binding of bindings) {
    const input = $(binding.input);
    const output = $(binding.output);
    if (!input || !output) continue;
    const initial = Math.round(clampRoomVolume(binding.read(), 1) * 100);
    input.value = String(initial);
    output.value = `${initial}%`;
    output.textContent = `${initial}%`;
    const handleInput = () => {
      const percent = Math.min(100, Math.max(0, Number(input.value) || 0));
      const value = clampRoomVolume(percent / 100, 0);
      output.value = `${percent}%`;
      output.textContent = `${percent}%`;
      binding.write(value);
      persistRoomAudioPreferences();
    };
    input.addEventListener("input", handleInput);
    cleanups.push(() => input.removeEventListener("input", handleInput));
  }
  applyRemoteAudioVolume();
  return () => cleanups.forEach(cleanup => cleanup());
}

function prepareAudioGraph() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Nettleseren støtter ikke Web Audio API.");

  // Request the browser's lowest-latency interactive graph for live microphone forwarding.
  // Retain a constructor fallback for browsers that reject AudioContext options.
  let context;
  try {
    context = new AudioContextClass({ latencyHint: LESSON_AUDIO_CONTEXT_LATENCY_HINT_SECONDS });
  } catch {
    try {
      context = new AudioContextClass({ latencyHint: "interactive" });
    } catch {
      context = new AudioContextClass();
    }
  }
  const resumePromise = context.resume();
  const mixDestination = context.createMediaStreamDestination();
  // Split piano audio into independent outgoing and local-monitor paths.
  // A local piano volume change therefore cannot alter the other participant's stream.
  const pianoOutput = context.createGain();
  pianoOutput.gain.value = 1;

  const pianoSendGain = context.createGain();
  pianoSendGain.gain.value = LESSON_AUDIO_MIX.piano;
  if (state.audioMode === "mixed") {
    pianoOutput.connect(pianoSendGain);
    pianoSendGain.connect(mixDestination);
  }

  const pianoMonitorGain = context.createGain();
  pianoMonitorGain.gain.value = state.pianoVolume;
  pianoOutput.connect(pianoMonitorGain);
  pianoMonitorGain.connect(context.destination);

  const remotePianoGain = context.createGain();
  remotePianoGain.gain.value = state.remotePianoVolume;
  remotePianoGain.connect(context.destination);

  const microphoneGain = context.createGain();
  microphoneGain.gain.value = 0;
  microphoneGain.connect(mixDestination);

  state.audioContext = context;
  state.mixDestination = mixDestination;
  state.pianoOutput = pianoOutput;
  state.pianoSendGain = pianoSendGain;
  state.pianoMonitorGain = pianoMonitorGain;
  state.remotePianoGain = remotePianoGain;
  state.microphoneGain = microphoneGain;

  return resumePromise.then(async () => {
    if (state.microphoneEnabled) await connectMicrophone();
  });
}

function createJitsiAudioTrackFromStream(stream, sourceType = "microphone") {
  const audioTracks = stream?.getAudioTracks?.() || [];
  if (audioTracks.length !== 1 || audioTracks[0].readyState !== "live") {
    throw new Error("A live microphone audio track is required.");
  }
  setMusicContentHint(audioTracks[0]);
  const tracks = window.JitsiMeetJS.createLocalTracksFromMediaStreams([{
    mediaType: "audio",
    sourceType,
    stream
  }]);
  if (!tracks?.length) throw new Error("Could not create the outgoing lesson audio track.");
  const jitsiTrack = tracks[0];
  const nativeTrack = jitsiTrack.getTrack?.();
  if (nativeTrack) setMusicContentHint(nativeTrack);
  return jitsiTrack;
}

function createMixedAudioTrack() {
  // Professional Audio uses the original microphone track directly. This removes
  // the MediaStreamAudioSource -> Gain -> MediaStreamDestination round-trip.
  // A silent graph track is used only when the participant joins with mic muted.
  if (state.audioMode === "separate" && state.microphoneStream?.getAudioTracks?.()[0]?.readyState === "live") {
    state.directMicrophoneTrack = true;
    state.mixedAudioTrack = createJitsiAudioTrackFromStream(state.microphoneStream, "microphone");
    return state.mixedAudioTrack;
  }
  const mixedStream = state.mixDestination.stream;
  mixedStream.getAudioTracks().forEach(setMusicContentHint);
  state.directMicrophoneTrack = false;
  const tracks = window.JitsiMeetJS.createLocalTracksFromMediaStreams([{
    mediaType: "audio",
    sourceType: state.audioMode === "separate" ? "microphone" : "piano-mix",
    stream: mixedStream
  }]);
  if (!tracks?.length) throw new Error("Kunne ikke opprette lydsporet for piano og mikrofon.");
  state.mixedAudioTrack = tracks[0];
  const outgoingTrack = state.mixedAudioTrack.getTrack?.();
  if (outgoingTrack) setMusicContentHint(outgoingTrack);
  return state.mixedAudioTrack;
}

async function replaceOutgoingAudioTrack(nextTrack) {
  const previousTrack = state.mixedAudioTrack;
  if (previousTrack && state.conference) {
    await state.conference.replaceTrack(previousTrack, nextTrack);
  } else if (previousTrack && state.localTracks.includes(previousTrack)) {
    state.localTracks = state.localTracks.map(track => track === previousTrack ? nextTrack : track);
  } else if (state.conference) {
    await state.conference.addTrack(nextTrack);
    state.localTracks.push(nextTrack);
  } else {
    state.localTracks = state.localTracks.map(track => track === previousTrack ? nextTrack : track);
  }
  if (previousTrack) {
    state.localTracks = state.localTracks.map(track => track === previousTrack ? nextTrack : track);
    try { await previousTrack.dispose?.(); } catch { /* The new track is already active. */ }
  } else if (!state.localTracks.includes(nextTrack)) {
    state.localTracks.push(nextTrack);
  }
  state.mixedAudioTrack = nextTrack;
}

function buildLessonMicrophoneConstraints(deviceId) {
  return createLessonMicrophoneConstraints(
    deviceId,
    state.audioMode,
    playbackEchoController.isPlaybackActive(),
    getSupportedLessonMicrophoneConstraints(),
    $("prejoin-audio-output")?.value === "headphones"
  );
}

async function connectMicrophone() {
  const existingTrack = state.microphoneStream?.getAudioTracks?.()[0] || null;
  if (state.audioMode === "separate" && existingTrack?.readyState === "live") {
    // If the room was joined muted, replace the silent placeholder with a direct
    // microphone track once the user explicitly enables the microphone.
    if (state.conference && state.mixedAudioTrack?.getTrack?.() !== existingTrack) {
      const nextTrack = createJitsiAudioTrackFromStream(state.microphoneStream, "microphone");
      await replaceOutgoingAudioTrack(nextTrack);
      state.directMicrophoneTrack = true;
      void applyMixedAudioSenderQuality();
    }
    return;
  }
  if (state.microphoneSource) {
    setRoomGain(state.microphoneGain, state.microphoneVolume);
    return;
  }
  const deviceId = $("native-microphone-device")?.value || $("prejoin-microphone").value;
  const constraints = buildLessonMicrophoneConstraints(deviceId);
  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  state.microphoneStream = stream;
  stream.getAudioTracks().forEach(setMusicContentHint);
  await playbackEchoController.sync();

  if (state.audioMode === "separate") {
    // Direct native track: no AudioContext processing or MediaStreamAudioDestinationNode.
    if (state.conference && state.mixedAudioTrack) {
      const nextTrack = createJitsiAudioTrackFromStream(stream, "microphone");
      try {
        await replaceOutgoingAudioTrack(nextTrack);
      } catch (error) {
        state.microphoneStream = null;
        stream.getTracks().forEach(track => track.stop());
        await playbackEchoController.sync();
        throw error;
      }
      state.directMicrophoneTrack = true;
      void applyMixedAudioSenderQuality();
    }
    return;
  }

  state.microphoneSource = state.audioContext.createMediaStreamSource(stream);
  state.microphoneSource.connect(state.microphoneGain);
  setRoomGain(state.microphoneGain, state.microphoneVolume);
}

async function switchMicrophoneDevice(deviceId) {
  if (!state.connected || !deviceId) return;
  if (state.audioMode === "separate") {
    const stream = await navigator.mediaDevices.getUserMedia(buildLessonMicrophoneConstraints(deviceId));
    stream.getAudioTracks().forEach(setMusicContentHint);
    const previousStream = state.microphoneStream;
    const previousTrack = state.mixedAudioTrack;
    state.microphoneStream = stream;
    await playbackEchoController.sync();
    const nextTrack = createJitsiAudioTrackFromStream(stream, "microphone");
    try {
      await replaceOutgoingAudioTrack(nextTrack);
      state.directMicrophoneTrack = true;
      stream.getAudioTracks().forEach(track => { track.enabled = state.microphoneEnabled; });
      void applyMixedAudioSenderQuality();
      previousStream?.getTracks().forEach(track => track.stop());
      setStatus("Mikrofonen er byttet.");
    } catch (error) {
      try { await nextTrack.dispose?.(); } catch {}
      stream.getTracks().forEach(track => track.stop());
      state.microphoneStream = previousStream;
      state.mixedAudioTrack = previousTrack;
      await playbackEchoController.sync();
      throw error;
    }
    return;
  }

  if (!state.audioContext || !state.microphoneGain) return;
  const stream = await navigator.mediaDevices.getUserMedia(buildLessonMicrophoneConstraints(deviceId));
  stream.getAudioTracks().forEach(setMusicContentHint);
  const nextSource = state.audioContext.createMediaStreamSource(stream);
  const previousSource = state.microphoneSource;
  const previousStream = state.microphoneStream;
  state.microphoneStream = stream;
  await playbackEchoController.sync();
  nextSource.connect(state.microphoneGain);
  state.microphoneSource = nextSource;
  try { previousSource?.disconnect(); } catch {}
  previousStream?.getTracks().forEach((track) => track.stop());
  setRoomGain(state.microphoneGain, state.microphoneEnabled ? state.microphoneVolume : 0);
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
  if (!state.audioContext || !state.mixedAudioTrack) {
    throw new Error("Lydforbindelsen er ikke klar ennå. Prøv igjen om et øjeblik.");
  }

  if (state.audioContext.state === "suspended") {
    await state.audioContext.resume();
  }

  if (state.audioMode === "separate") {
    if (enabled) await connectMicrophone();
    state.microphoneStream?.getAudioTracks().forEach(track => { track.enabled = enabled; });
  } else if (enabled) {
    await connectMicrophone();
    state.microphoneStream?.getAudioTracks().forEach((track) => { track.enabled = true; });
    setRoomGain(state.microphoneGain, state.microphoneVolume);
  } else {
    setRoomGain(state.microphoneGain, 0);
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
  const cameraOff = document.createElement("span");
  cameraOff.className = "native-video-off";
  cameraOff.textContent = "Kameraet er av";
  cameraOff.hidden = true;
  tile.append(video, label, cameraOff);
  $("meeting-grid").append(tile);
  state.tiles.set(key, { tile, video, label, cameraOff });
  $("meeting-grid").hidden = false;
  return state.tiles.get(key);
}

function participantName(participantId) {
  const participant = state.conference?.getParticipantById?.(participantId);
  return participant?.getDisplayName?.() || "Deltaker";
}

function applyRemoteAudioLatencyTarget(track, attempt = 0) {
  if (!track || track.getType?.() !== "audio" || track.isLocal?.() ||
      state.disposed || state.leaving || !state.conference) return false;
  const nativeTrack = track.getTrack?.();
  const activePeerConnection = state.conference.getActivePeerConnection?.();
  // Jitsi returns a TraceablePeerConnection wrapper; native WebRTC methods live on .peerconnection.
  const peerConnection = activePeerConnection?.peerconnection || activePeerConnection;
  const receivers = peerConnection?.getReceivers?.() || [];
  const audioReceivers = receivers.filter(receiver => receiver?.track?.kind === "audio");
  const matchingReceivers = nativeTrack?.id
    ? audioReceivers.filter(item => item.track?.id === nativeTrack.id)
    : [];
  // A 1:1 lesson has one remote audio receiver; use it when Jitsi has not exposed
  // the same MediaStreamTrack identifier through the wrapper yet.
  const targetReceivers = matchingReceivers.length
    ? matchingReceivers
    : audioReceivers.length === 1 ? audioReceivers : [];
  if (targetReceivers.length) {
    let appliedCount = 0;
    const receiverDetails = [];
    for (const receiver of targetReceivers) {
      const applied = applyLessonAudioJitterBufferTarget(receiver);
      if (applied) appliedCount += 1;
      receiverDetails.push({
        applied,
        property: "jitterBufferTarget" in receiver ? "jitterBufferTarget"
          : "playoutDelayHint" in receiver ? "playoutDelayHint" : "unsupported",
        actualTargetMs: Number.isFinite(Number(receiver.jitterBufferTarget))
          ? Number(receiver.jitterBufferTarget)
          : Number.isFinite(Number(receiver.playoutDelayHint))
            ? Number(receiver.playoutDelayHint) * 1000 : null
      });
    }
    const details = {
      applied: appliedCount > 0,
      requestedMs: LESSON_AUDIO_JITTER_BUFFER_TARGET_MS,
      receivers: receiverDetails,
      route: state.conference.isP2PActive?.() ? "p2p" : "jvb",
      updatedAt: Date.now()
    };
    state.remoteAudioLatencyDetails.set(track.getId(), details);
    console.info("Melody Voice incoming voice playout target", details);
    return appliedCount > 0;
  }
  // Allow the active P2P/JVB receiver to appear after the remote track event.
  if (attempt < 8) {
    window.setTimeout(() => applyRemoteAudioLatencyTarget(track, attempt + 1), 125 * (attempt + 1));
  } else {
    const details = {
      applied: false,
      requestedMs: LESSON_AUDIO_JITTER_BUFFER_TARGET_MS,
      receivers: [],
      route: state.conference.isP2PActive?.() ? "p2p" : "jvb",
      reason: "audio receiver not found",
      updatedAt: Date.now()
    };
    state.remoteAudioLatencyDetails.set(track.getId(), details);
    console.warn("Melody Voice could not find the active inbound audio receiver for playout tuning", details);
  }
  return false;
}

async function applyMixedAudioSenderQuality(attempt = 0) {
  if (state.disposed || state.leaving || !state.conference) return false;
  const mediaTrack = state.mixedAudioTrack?.getTrack?.();
  const activePeerConnection = state.conference.getActivePeerConnection?.();
  // Jitsi returns a TraceablePeerConnection wrapper; native WebRTC methods live on .peerconnection.
  const peerConnection = activePeerConnection?.peerconnection || activePeerConnection;
  const audioSenders = peerConnection?.getSenders?.().filter(sender => sender?.track?.kind === "audio") || [];
  const sender = audioSenders.find(item => mediaTrack?.id && item.track?.id === mediaTrack.id) ||
    (audioSenders.length === 1 ? audioSenders[0] : null);
  if (!sender) {
    if (attempt < 4) {
      window.setTimeout(() => { void applyMixedAudioSenderQuality(attempt + 1); }, 150 * (attempt + 1));
    }
    return false;
  }
  const applied = await applyLessonAudioSenderBitrateLimit(sender);
  if (applied) {
    console.info("Melody Voice outgoing audio bitrate ceiling applied", {
      maxBitrateBps: LESSON_AUDIO_MAX_BITRATE_BPS,
      route: state.directMicrophoneTrack ? "direct-microphone" : "web-audio-mix"
    });
  }
  return applied;
}

function handleTrackAdded(track) {
  const trackId = track.getId();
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
    tile.video.id = `native-track-${trackId}`;
    tile.video.dataset.trackId = trackId;
    track.attach(tile.video);
    tile.tile.classList.remove("is-audio-only");
    syncVideoTrackState(track, state.tiles);
  } else if (track.getType() === "audio" && !track.isLocal()) {
    const audio = document.createElement("audio");
    audio.id = `native-track-${track.getId()}`;
    audio.autoplay = true;
    audio.playsInline = true;
    audio.dataset.participantId = track.getParticipantId();
    audio.dataset.roomRemoteAudio = "true";
    audio.volume = clampRoomVolume(state.remoteAudioVolume, 1);
    $("native-audio-host").append(audio);
    state.remoteAudioTracks.set(trackId, track);
    track.attach(audio);
    applyRemoteAudioLatencyTarget(track);
    applyRemoteAudioVolume();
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
  if (track.getType() === "audio" && !track.isLocal()) {
    state.remoteAudioTracks.delete(trackId);
    state.remoteAudioLatencyDetails.delete(trackId);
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
  conference.on(events.TRACK_MUTE_CHANGED, (track) => {
    syncVideoTrackState(track, state.tiles);
  });
  // Jitsi can switch a two-person call between JVB and P2P after joining.
  // Reapply the audio playout target to the newly active native PeerConnection.
  if (events.P2P_STATUS) {
    conference.on(events.P2P_STATUS, () => {
      for (const track of state.remoteAudioTracks.values()) {
        applyRemoteAudioLatencyTarget(track);
      }
    });
  }
  conference.on(events.CONFERENCE_JOINED, async () => {
    if(state.disposed||state.leaving||state.conference!==conference)return;
    state.connected = true;
    state.hasJoinedRoom = true;
    void applyMixedAudioSenderQuality();
    syncLessonCompletionControls();
    sessionClock.start();
    const audioDiagnostics = $("room-audio-diagnostics");
    if (audioDiagnostics) audioDiagnostics.hidden = false;
    window.clearInterval(state.audioStatsTimer);
    state.audioStatsTimer = 0;
    void updateProfessionalAudioDiagnostics();
    state.audioStatsTimer = window.setInterval(() => { void updateProfessionalAudioDiagnostics(); }, 5000);
    const guideButton=document.querySelector("[data-onboarding-room]");
    if(guideButton&&["teacher","student"].includes(state.roomData?.role)){
      guideButton.dataset.role=state.roomData.role;
      document.dispatchEvent(new CustomEvent("melody:room-guide-ready",{detail:{role:state.roomData.role}}));
    }
    $("room-session-timer").hidden=false;
    $("room-fair-time").hidden=false;
    fairTimeDisplayClock.start();
    if(!state.fairTime){
      state.fairTime=createFairTimeSession({client:supabase,lessonId,onUpdate:result=>{
        fairTimeDisplayClock.update(result);
      },onStatus:status=>{
        $("room-fair-time").dataset.state=status;
        const labels={no:{active:"Bekreftet undervisningstid",waiting:"Venter på begge deltakere",scheduled:"Venter på startvinduet",paused:"Tidsregistrering på pause"},en:{active:"Confirmed lesson time",waiting:"Waiting for both participants",scheduled:"Waiting for the lesson window",paused:"Time tracking paused"},uk:{active:"Навчальний час підтверджено",waiting:"Очікуємо обох учасників",scheduled:"Очікуємо початку часового вікна",paused:"Облік часу призупинено"},ru:{active:"Учебное время подтверждено",waiting:"Ожидаем обоих участников",scheduled:"Ожидаем начала временного окна",paused:"Учёт времени приостановлен"}};$("room-fair-status").textContent=(labels[document.documentElement.lang]||labels.no)[status]||"";
      }});
      state.fairTime.start();
    }
    if (state.roomData?.role === "teacher") state.teacherPresent = true;
    syncWorkspaceModeControls();
    $("lesson-prejoin").hidden = true;
    $("lesson-room-placeholder").hidden = true;
    const videoStage = document.querySelector(".video-stage");
    if (videoStage) videoStage.hidden = false;
    $("meeting-grid").hidden = false;
    $("native-call-controls").hidden = false;
    unbindRoomAudioControls();
    unbindRoomAudioControls = bindRoomAudioControls();
    updateRoomAudioModeLabels();
    updateMidiLatencyDisplay();
    setRoomGain(state.microphoneGain, state.microphoneEnabled ? state.microphoneVolume : 0);
    setRoomGain(state.pianoMonitorGain, state.pianoVolume);
    applyRemoteAudioVolume();
    setWorkspaceLayout("video", false);
    state.joining = false;
    syncCallControls();
    await refreshDevices().catch(() => {});
    setStatus("Du er tilkoblet det private undervisningsrommet.");

    try {
      const studioTools = await initializeLessonStudioTools({
        lessonId,
        roomData: state.roomData,
        initialLayout: $("jitsi-container")?.dataset.layout || "video",
        audioContext: state.audioContext,
        pianoDestination: state.audioMode === "separate" ? state.pianoMonitorGain : state.pianoOutput,
        remotePianoDestination: state.remotePianoGain,
        audioMode: state.audioMode
      });
      if(!state.connected||state.leaving||state.disposed||state.conference!==conference){studioTools.destroy();return;}
      state.studioTools=studioTools;
      syncWorkspaceModeControls();
    } catch (error) {
      if(!state.connected||state.leaving||state.disposed)return;
      console.error("Lesson workspace tools failed", { message: error?.message || "Unknown error" });
      $("studio-sync-status").textContent = "VERKTØY UTILGJENGELIGE";
      $("studio-sync-status").dataset.state = "error";
    }
  });
  if(events.CONNECTION_INTERRUPTED) conference.on(events.CONNECTION_INTERRUPTED,()=>{state.fairTime?.pause();fairTimeDisplayClock.pause();});
  if(events.CONNECTION_RESTORED) conference.on(events.CONNECTION_RESTORED,()=>{if(state.connected&&!state.leaving){state.fairTime?.start();fairTimeDisplayClock.start();}});
  conference.on(events.CONFERENCE_LEFT, () => {
    if(!state.disposed&&!state.leaving&&state.conference===conference&&sessionClock.hasStarted)void leaveMeeting();
  });
  conference.on(events.USER_JOINED, (id) => {
    state.remoteParticipantPresent = true;
    clearRemoteParticipantGraceTimer();
    createVideoTile(id, false, participantName(id));
    setStatus("En deltaker ble med i undervisningsrommet.");
  });
  conference.on(events.USER_LEFT, (id) => {
    const tile = state.tiles.get(String(id));
    tile?.tile.remove();
    state.tiles.delete(String(id));

    // A lesson room has one teacher and one student. When the teacher leaves,
    // the student closes their own Fair Time presence so the server can
    // finalize the shared interval before the teacher records completion.
    if (state.roomData?.role !== "student" || !state.connected || state.leaving) return;
    state.remoteParticipantPresent = false;
    clearRemoteParticipantGraceTimer();
    setStatus("Læreren er frakoblet. Venter på at forbindelsen skal gjenopprettes.");
    state.remoteUserLeftTimer = window.setTimeout(() => {
      state.remoteUserLeftTimer = 0;
      if (state.disposed || state.leaving || !state.connected || state.remoteParticipantPresent) return;
      void leaveMeeting({ endMessage: "Læreren har forlatt undervisningsrommet." });
    }, 10000);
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

function fairTimeFinalizationLabel(status) {
  const labels={
    no:{pending:"Avslutter tidsregistreringen …",done:"Tidsregistreringen er fullført.",timeout:"Venter fortsatt på den andre deltakeren. Den endelige tiden er ikke bekreftet ennå."},
    en:{pending:"Finalizing lesson time …",done:"Lesson time finalized.",timeout:"Still waiting for the other participant. Final time is not confirmed yet."},
    uk:{pending:"Завершуємо облік часу …",done:"Облік навчального часу завершено.",timeout:"Очікуємо другого учасника. Остаточний час ще не підтверджено."},
    ru:{pending:"Завершаем учёт времени …",done:"Учебное время окончательно подтверждено.",timeout:"Ожидаем второго участника. Итоговое время пока не подтверждено."}
  };
  const language=document.documentElement.lang;
  return (labels[language]||labels.no)[status];
}

function updateLessonEndedFairTime(result) {
  if(!result)return;
  if(Number.isFinite(Number(result.actual_ms)))$("lesson-ended-fair-elapsed").textContent=formatFairTime(result.actual_ms);
  if(Number.isFinite(Number(result.planned_ms)))$("lesson-ended-fair-remaining").textContent=({en:"Scheduled time: ",uk:"Запланований час: ",ru:"Запланированное время: "}[document.documentElement.lang]||"Avtalt tid: ")+formatFairTime(result.planned_ms);
  const status=$("lesson-ended-fair-status");
  if(status){
    status.hidden=false;
    status.textContent=fairTimeFinalizationLabel(result.finalized?"done":result.timed_out?"timeout":"pending");
  }
}

function startFairTimeFinalization({maxWait=300000,restart=false}={}) {
  if(!state.fairTime||!lessonId)return Promise.resolve(null);
  if(!restart&&state.fairTimeFinalizer?.running&&state.fairTimeFinalizationPromise){
    return state.fairTimeFinalizationPromise;
  }
  state.fairTimeFinalizer?.stop();
  let resolveFinalization;
  let resolved=false;
  const finalizationPromise=new Promise(resolve=>{resolveFinalization=resolve;});
  const finish=result=>{
    if(resolved)return;
    resolved=true;
    resolveFinalization(result);
  };
  state.fairTimeFinalizationPromise=finalizationPromise;
  state.fairTimeFinalizer=createFairTimeFinalizer({
    client:supabase,
    lessonId,
    maxWait,
    onUpdate:result=>{
      if(result?.error){console.warn("Fair Time final snapshot unavailable",result.error);return;}
      updateLessonEndedFairTime(result);
      if(result?.finalized||result?.timed_out)finish(result);
    }
  });
  state.fairTimeFinalizer.start();
  return finalizationPromise;
}

function showLessonEnded(elapsed,endMessage=null) {
  $("room-session-timer").hidden=true;
  $("lesson-ended-elapsed").textContent=formatLessonElapsed(elapsed);
  $("room-fair-time").hidden=true;
  const description=$("lesson-ended-description");
  if(description)description.textContent=endMessage||"Du har forlatt undervisningsrommet.";
  if(!state.completingLesson&&!endMessage)setLessonCompletionStatus("");
  const confirmed=state.fairTime?.latest;
  if(confirmed){
    $("lesson-ended-fair").hidden=false;
    updateLessonEndedFairTime(confirmed);
  }
  const destination=getRoleDashboardPath(state.roomData?.role);
  if(destination)$("lesson-ended-home").href=destination;
  $("lesson-prejoin").hidden=true;
  $("lesson-room-placeholder").hidden=true;
  $("lesson-studio-workspace").hidden=true;
  $("workspace-content").hidden=true;
  $("lesson-workspace-frame").removeAttribute("data-layout");
  $("lesson-workspace-frame").dataset.mode="video";
  $("lesson-workspace-frame").classList.remove("workspace-layout-no-video");
  $("jitsi-container").removeAttribute("data-layout");
  closeWorkspaceLayoutMenu();
  $("lesson-tools-toolbar").hidden=true;
  $("lesson-ended").hidden=false;
  setStatus(endMessage||"Du har forlatt undervisningsrommet.");
  syncLessonCompletionControls();
  $("lesson-ended-title").focus({preventScroll:true});
}

async function leaveMeeting({endMessage=null,completionFlow=false}={}) {
  if(state.leaving||state.disposed)return;
  state.leaving=true;
  clearRemoteParticipantGraceTimer();
  document.dispatchEvent(new Event("melody:room-guide-close"));
  const elapsed=sessionClock.stop();
  fairTimeDisplayClock.stop();
  state.connected=false;
  syncWorkspaceModeControls();
  try {
    if(state.fairTime) await Promise.race([state.fairTime.stop(),new Promise(resolve=>setTimeout(resolve,3000))]);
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
    disposeLocalTracks();
  } finally {
    cleanupAudioGraph();
    state.conference = null;
    state.connected = false;
    state.teacherPresent = false;
    syncWorkspaceModeControls();
    $("native-call-controls").hidden = true;
    $("meeting-grid").hidden = true;
    if(!state.disposed&&elapsed!==null){
      showLessonEnded(elapsed,endMessage);
      if(!completionFlow)startFairTimeFinalization();
    }else if(!state.disposed&&endMessage){
      showLessonEnded(0,endMessage);
    }else if(!state.disposed){
      setStatus("Du har forlatt videorommet. Timen er fortsatt planlagt.");
    }
    if(state.roomData?.role==="student")removeLessonStatusChannel();
    state.leaving=false;
    syncLessonCompletionControls();
  }
}

function clearLocalTrackReferences() {
  state.localTracks = [];
  state.videoTracks = [];
  state.mixedAudioTrack = null;
  state.directMicrophoneTrack = false;
  state.remoteAudioTracks.clear();
  state.remoteAudioLatencyDetails.clear();
}

function disposeLocalTracks() {
  for (const track of state.localTracks) {
    try { track.dispose?.(); } catch { /* Track may already be disposed. */ }
  }
  state.localTracks = [];
  state.videoTracks = [];
  state.mixedAudioTrack = null;
  state.directMicrophoneTrack = false;
  state.remoteAudioTracks.clear();
}

function cleanupAudioGraph() {
  state.microphoneStream?.getTracks().forEach((track) => track.stop());
  state.mixDestination?.stream?.getTracks?.().forEach((track) => track.stop());
  state.audioContext?.close?.().catch(() => {});
  state.microphoneStream = null;
  state.directMicrophoneTrack = false;
  state.microphoneSource = null;
  state.microphoneGain = null;
  void playbackEchoController.sync();
  state.mixDestination = null;
  state.pianoOutput = null;
  state.pianoSendGain = null;
  state.pianoMonitorGain = null;
  state.remotePianoGain = null;
  window.clearInterval(state.audioStatsTimer);
  state.audioStatsTimer = 0;
  state.audioStatsInFlight = false;
  state.audioStatsPrevious.clear();
  state.remoteAudioLatencyDetails.clear();
  state.audioContext = null;
}

async function startLessonRoom() {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData?.session?.user) {
    window.location.replace("./index.html");
    return;
  }
  state.userId = sessionData.session.user.id;
  restoreRoomAudioPreferences(state.userId);

  if (!lessonId) {
    const { data: membership, error: membershipError } = await supabase
      .from("studio_members").select("role")
      .eq("user_id", sessionData.session.user.id)
      .eq("role", "student").eq("status", "active").limit(1).maybeSingle();
    if (membershipError) throw membershipError;
    if (membership) {
      window.location.replace("./student-lesson-room.html");
      return;
    }
    showError("Åpne et planlagt undervisningsrom fra kalenderen.");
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
  watchLessonCompletion();
  syncLessonCompletionControls();
  updateRoomAudioModeLabels();
  updateMidiLatencyDisplay();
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
window.addEventListener("offline",()=>{state.fairTime?.pause();fairTimeDisplayClock.pause();});
window.addEventListener("online",()=>{if(state.connected&&!state.leaving){state.fairTime?.start();fairTimeDisplayClock.start();}});
navigator.mediaDevices?.addEventListener?.("devicechange", () => refreshDevices().catch(() => {}));
$("native-leave").addEventListener("click", leaveMeeting);
$("lesson-complete-live")?.addEventListener("click", completeLessonFromRoom);
$("lesson-complete-ended")?.addEventListener("click", completeLessonFromRoom);

window.addEventListener("pagehide", () => {
  state.disposed = true;
  sessionClock.stop();
  void state.fairTime?.stop();
  state.fairTimeFinalizer?.stop();
  clearRemoteParticipantGraceTimer();
  removeLessonStatusChannel();
  unbindWorkspaceLayoutMenu();
  unbindRoomDeviceMenu();
  unbindRoomAudioControls();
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
