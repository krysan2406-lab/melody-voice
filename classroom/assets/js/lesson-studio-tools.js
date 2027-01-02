import { createMidiInput } from "./core/midi-input.js?v=20261215-midi1";
import { midiNoteName, describeMidiNote } from "./core/midi-note.js?v=20261220-midi-pitch1";
import { bindPianoKeyboard } from "./core/piano-keyboard.js?v=20261215-piano1";
import { renderScoreLibrary, bindScoreLibrary } from "./core/score-library.js?v=20261215-score1";
import { escapeHtml as escapeMaterialHtml } from "./core/security.js";
import { validateWorkspacePayload, validWorkspacePresence, createWorkspaceRateLimiter, createWorkspaceListeners } from "./core/workspace-realtime.js?v=20270102-youtube-clock-handshake1";
import { createWorkspaceLayoutSync } from "./core/workspace-layout-sync.js?v=20270101-materials-room1";
import { readPages } from "./core/query-pages.js";
import { supabase } from "./core/supabase-client.js";
import { createRealtimeStatusHandler } from "./core/realtime-status.js";
import { createMaterialId, makeMaterialStoragePath, inspectMaterialFile, uploadMaterialFile, downloadMaterialFile, formatMaterialSize, materialTypeLabel, materialIcon, explainMaterialError } from "./classroom-materials-common.js";
import { resolveLessonVideoEmbed } from "./resource-embed.js?v=20261217-room-beta1";

const PDFJS_VERSION = "6.5.438";
const PDFJS_URL = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.mjs`;
const PDFJS_WORKER_URL = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.mjs`;
const MATERIAL_BUCKET = "classroom-materials";
const MATERIAL_SYNC_INTERVAL_MS = 1000;
const MATERIAL_SYNC_DRIFT_THRESHOLD_SECONDS = 0.7;

function setLocalPlaybackAudioActive(sourceId, active) {
  window.dispatchEvent(new CustomEvent("lesson-local-playback-audio", {
    detail: { sourceId, active: active === true }
  }));
}
import { WORKSPACE_LAYOUT_IDS, WORKSPACE_MODE_LAYOUTS, WORKSPACE_LAYOUTS } from "./core/workspace-layout.js?v=20270101-materials-room1";
import { YOUTUBE_SYNC_INTERVAL_MS, YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT, YOUTUBE_CLOCK_SYNC_RETRY_INTERVAL_MS, YOUTUBE_CLOCK_SYNC_MAX_ATTEMPTS, getYouTubeClockSyncSample, selectYouTubeClockOffset, getYouTubePlaybackSyncPlan } from "./core/youtube-playback-sync.js?v=20270102-youtube-clock-sync1";

function hasNotesPane(layout = state.currentLayout) {
  return WORKSPACE_LAYOUTS[layout]?.notes === true;
}

function hasVideoResourcePane(layout = state.currentLayout) {
  return Boolean(WORKSPACE_LAYOUTS[layout]?.resource || WORKSPACE_LAYOUTS[layout]?.materials);
}

const $ = (id) => document.getElementById(id);
const state = {
  lessonId: null,
  roomData: null,
  userId: null,
  remoteId: null,
  remoteRole: null,
  listeners: null,
  rateLimiter: createWorkspaceRateLimiter(),
  workspaceGeneration: 0,
  resourceGeneration: 0,
  pianoResizeObserver: null,
  pendingTimers: new Set(),
  role: null,
  channel: null,
  connected: false,
  materials: [],
  activeMaterial: null,
  activePdfMaterial: null,
  pdfOpenSequence: 0,
  pdfPendingId: null,
  pdfOpening: false,
  activeFileUrl: "",
  activeMediaId: null,
  mediaLastBroadcastAt: 0,
  materialRefreshTimer: 0,
  pdf: null,
  pageNumber: 1,
  renderTask: null,
  renderVersion: 0,
  strokes: [],
  activeStroke: null,
  tool: "pen",
  color: "#b34d3c",
  channelStatus: "connecting",
  audioContext: null,
  pianoDestination: null,
  remotePianoDestination: null,
  ownsAudioContext: false,
  audioEnabled: false,
  remotePianoInstrument: null,
  pianoSampleLoader: null,
  activeNotes: new Map(),
  locallyHeldNotes: new Set(),
  localNoteSources: new Map(),
  midiInput: null,
  midiObserver: null,
  audioLoadPromise: null,
  remoteVisualNotes: new Set(),
  remoteActiveStrokes: new Map(),
  currentMode: "video",
  modeUpdatedAt: 0,
  currentLayout: "video",
  layoutUpdatedAt: 0,
  currentResourceUrl: "",
  currentResourceType: "",
  youtubeVideoId: "",
  youtubePlayer: null,
  youtubePlayerReady: false,
  youtubePlaybackOwner: null,
  youtubeSuppressUntil: 0,
  youtubeRemoteSentAt: 0,
  pendingYoutubePlayback: null,
  youtubeClockOffsetMs: null,
  youtubeClockSyncReady: false,
  youtubeClockSyncSamples: [],
  youtubeClockSyncPending: new Map(),
  youtubeClockSyncAttempts: 0,
  youtubeClockSyncTimer: null,
  youtubeSyncTimer: null,
  pianoScrollFrame: 0,
  pianoPointer: null,
  audioMode: "mixed",
  remotePianoAudioViaMeeting: null,
  midiLatencyTimer: 0,
  pendingMidiPings: new Map(),
  midiLatencySamples: [],
  lastStrokeBroadcastAt: 0,
  resizeObserver: null,
  resizeTimer: null,
  destroyed: false
};

let layoutSync = null;
let pdfjsPromise = null;
let pianoLibraryPromise = null;
let youtubeApiPromise = null;

function makeId() {
  return globalThis.crypto?.randomUUID?.() ||
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
      const value = Math.random() * 16 | 0;
      return (char === "x" ? value : (value & 3 | 8)).toString(16);
    });
}

function setStatus(message, stateName = "info") {
  const node = $("studio-sync-status");
  if (!node) return;
  node.textContent = message;
  node.dataset.state = stateName;
}

function setPageLabel() {
  const label = $("studio-page-label");
  if (!label) return;
  label.textContent = state.pdf
    ? `SIDE ${state.pageNumber} / ${state.pdf.numPages}`
    : "INGEN NOTER";
  const ready=Boolean(state.pdf && state.activePdfMaterial && !state.pdfOpening);
  $("studio-prev-page").disabled = !ready || state.pageNumber <= 1;
  $("studio-next-page").disabled = !ready || state.pageNumber >= state.pdf.numPages;
  $("studio-clear-page").disabled = !ready || state.role !== "teacher";
  const bar=$("studio-score-tool-bar");if(bar)bar.hidden=!ready;
}

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(PDFJS_URL).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

function channelPayload(message) {
  return message?.payload || message || {};
}
function listen(target,event,handler,options) {
  state.listeners?.on(target,event,handler,options);
}
function workspaceTimeout(fn,delay) {
  const timer=window.setTimeout(()=>{state.pendingTimers.delete(timer);if(!state.destroyed)fn();},delay);
  state.pendingTimers.add(timer);
  return timer;
}
function incoming(event, handler) {
  return message => {
    if(state.destroyed || !state.connected) return;
    const payload=channelPayload(message);
    if(!state.rateLimiter.allow(event) || !validateWorkspacePayload(event,payload,{localId:state.userId,remoteId:state.remoteId,remoteRole:state.remoteRole,lessonId:state.lessonId})) return;
    Promise.resolve().then(()=>{if(!state.destroyed&&state.connected)return handler(message);}).catch(error=>console.warn("Workspace event failed",{event,message:error?.message}));
  };
}

function broadcastPiano(event, payload) {
  // Supabase Realtime preserves WebSocket message order. Do not serialize note
  // events behind server ACKs: rapid MIDI chords must be dispatched immediately.
  return broadcast(event, payload);
}

async function sendMidiLatencyPing() {
  if (state.audioMode !== "separate" || !state.channel || !state.connected || state.destroyed) return;
  const pingId = makeId();
  state.pendingMidiPings.set(pingId, performance.now());
  while (state.pendingMidiPings.size > 8) {
    state.pendingMidiPings.delete(state.pendingMidiPings.keys().next().value);
  }
  const sent = await broadcast("piano-latency-ping", { userId: state.userId, pingId }, { quiet: true });
  if (!sent) state.pendingMidiPings.delete(pingId);
}

function recordMidiLatencyPong(payload) {
  const startedAt = state.pendingMidiPings.get(payload.pingId);
  if (!Number.isFinite(startedAt)) return;
  state.pendingMidiPings.delete(payload.pingId);
  const rttMs = Math.max(0, performance.now() - startedAt);
  state.midiLatencySamples.push(rttMs);
  if (state.midiLatencySamples.length > 9) state.midiLatencySamples.shift();
  const sorted = [...state.midiLatencySamples].sort((a, b) => a - b);
  const medianRttMs = sorted[Math.floor(sorted.length / 2)];
  window.dispatchEvent(new CustomEvent("lesson-midi-latency", {
    detail: {
      rttMs: Math.round(rttMs),
      medianRttMs: Math.round(medianRttMs),
      sampleCount: sorted.length
    }
  }));
}

async function broadcast(event, payload, {quiet=false} = {}) {
  if (!state.channel || !state.connected || state.destroyed) return false;
  try {
    const result = await state.channel.send({ type: "broadcast", event, payload });
    if (result !== "ok") throw new Error("Broadcast was not acknowledged: " + result);
    return true;
  } catch (error) {
    console.warn("Lesson workspace broadcast failed", {
      event,
      message: error?.message || "Unknown error"
    });
    if(!quiet) setStatus("Tilkoblingen er ustabil. Endringene lagres lokalt.", "warning");
    return false;
  }
}



function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      youtubeApiPromise = null;
      reject(new Error("Kunne ikke laste YouTube-spilleren."));
    }, 15000);

    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReady === "function") {
        try { previousReady(); } catch (error) {
          console.warn("Previous YouTube API callback failed", error);
        }
      }
      window.clearTimeout(timeout);
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube-spilleren ble ikke initialisert."));
    };

    let script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!script) {
      script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        youtubeApiPromise = null;
        reject(new Error("Kunne ikke laste YouTube IFrame API."));
      };
      document.head.append(script);
    }
  });

  return youtubeApiPromise;
}

function clearYouTubePlayer() {
  if (state.youtubeVideoId) setLocalPlaybackAudioActive("youtube:" + state.youtubeVideoId, false);
  if (state.youtubeSyncTimer) {
    window.clearInterval(state.youtubeSyncTimer);
    state.youtubeSyncTimer = null;
  }
  if (state.youtubePlayer) {
    const existingFrame = $("studio-resource-frame");
    const frameWrap = $("studio-link-frame-wrap");
    try { state.youtubePlayer.destroy?.(); } catch { /* The iframe may already be gone. */ }
    if (existingFrame && !existingFrame.isConnected && frameWrap) {
      const replacementFrame = existingFrame.cloneNode(false);
      frameWrap.replaceChildren(replacementFrame);
    }
  }
  state.youtubePlayer = null;
  state.youtubePlayerReady = false;
  state.youtubeVideoId = "";
  state.pendingYoutubePlayback = null;
  state.youtubeSuppressUntil = 0;
  state.youtubeRemoteSentAt = 0;
  if (state.youtubeClockSyncTimer) window.clearTimeout(state.youtubeClockSyncTimer);
  state.youtubeClockSyncTimer = null;
  state.youtubeClockOffsetMs = null;
  state.youtubeClockSyncReady = false;
  state.youtubeClockSyncSamples = [];
  state.youtubeClockSyncPending.clear();
  state.youtubeClockSyncAttempts = 0;
}

function clearExternalResourceState() {
  clearYouTubePlayer();
  state.currentResourceUrl = "";
  state.currentResourceType = "";
  state.youtubePlaybackOwner = null;
  const frame = $("studio-resource-frame");
  if (frame) {
    frame.onload = null;
    frame.onerror = null;
    frame.removeAttribute("src");
  }
  const frameWrap = $("studio-link-frame-wrap");
  if (frameWrap) frameWrap.hidden = true;
  const empty = $("studio-link-empty");
  if (empty) empty.hidden = false;
  const newTab = $("studio-link-new-tab");
  if (newTab) newTab.disabled = true;
  const status = $("studio-link-status");
  if (status) status.textContent = "";
  const input=$("studio-link-url");if(input)input.value="";
}

function youtubePlayerState() {
  try { return state.youtubePlayer?.getPlayerState?.() ?? -1; }
  catch { return -1; }
}

function publishYoutubePlayback() {
  if (!state.youtubePlayerReady || !state.youtubePlayer || !state.youtubeVideoId || state.destroyed ||
      state.youtubePlaybackOwner !== state.userId || Date.now() < state.youtubeSuppressUntil) return;
  const playerState = youtubePlayerState();
  if (![0, 1, 2].includes(playerState)) return;

  broadcast("youtube-playback", {
    videoId: state.youtubeVideoId,
    playerState,
    currentTime: Math.max(0, Number(state.youtubePlayer.getCurrentTime?.()) || 0),
    sentAt: Date.now(),
    userId: state.userId,
    role: state.role
  });
}

function startYoutubePlaybackHeartbeat() {
  if (state.youtubeSyncTimer) window.clearInterval(state.youtubeSyncTimer);
  state.youtubeSyncTimer = window.setInterval(() => {
    if (state.youtubePlaybackOwner !== state.userId) return;
    publishYoutubePlayback();
  }, YOUTUBE_SYNC_INTERVAL_MS);
}

function finishYoutubeClockSync(videoId) {
  if (state.destroyed || state.youtubeVideoId !== videoId || state.youtubeClockSyncReady) return;
  if (state.youtubeClockSyncTimer) window.clearTimeout(state.youtubeClockSyncTimer);
  state.youtubeClockSyncTimer = null;
  const estimate = selectYouTubeClockOffset(state.youtubeClockSyncSamples);
  state.youtubeClockOffsetMs = estimate?.offsetMs ?? null;
  state.youtubeClockSyncReady = true;
  state.youtubeClockSyncPending.clear();
  state.pendingYoutubePlayback = null;
  state.youtubeRemoteSentAt = 0;

  console.info("Melody Voice YouTube initial clock synchronization", {
    calibrated: Boolean(estimate),
    offsetMs: estimate ? Math.round(estimate.offsetMs) : null,
    medianRttMs: estimate ? Math.round(estimate.medianRttMs) : null,
    samples: estimate?.sampleCount || 0
  });

  // Ask the owner for a fresh authoritative snapshot after calibration.
  void broadcast("youtube-state-request", {
    userId: state.userId,
    role: state.role,
    videoId,
    clockSyncReady: true
  }, { quiet: true });
}

function requestYoutubeClockSync(videoId) {
  if (state.destroyed || state.role !== "student" || !state.youtubePlayerReady ||
      state.youtubeVideoId !== videoId || state.youtubeClockSyncReady) return;
  if (state.youtubeClockSyncSamples.length >= YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT ||
      state.youtubeClockSyncAttempts >= YOUTUBE_CLOCK_SYNC_MAX_ATTEMPTS) {
    finishYoutubeClockSync(videoId);
    return;
  }

  const requestId = makeId();
  const clientSentAt = Date.now();
  const clientSentMono = performance.now();
  state.youtubeClockSyncAttempts += 1;
  state.youtubeClockSyncPending.set(requestId, { clientSentAt, clientSentMono });
  while (state.youtubeClockSyncPending.size > YOUTUBE_CLOCK_SYNC_MAX_ATTEMPTS) {
    state.youtubeClockSyncPending.delete(state.youtubeClockSyncPending.keys().next().value);
  }

  void broadcast("youtube-clock-sync-request", {
    userId: state.userId,
    role: state.role,
    videoId,
    requestId,
    clientSentAt
  }, { quiet: true }).then(sent => {
    if (!sent) state.youtubeClockSyncPending.delete(requestId);
  });

  if (state.youtubeClockSyncTimer) window.clearTimeout(state.youtubeClockSyncTimer);
  state.youtubeClockSyncTimer = window.setTimeout(
    () => requestYoutubeClockSync(videoId),
    YOUTUBE_CLOCK_SYNC_RETRY_INTERVAL_MS
  );
}

function replyYoutubeClockSync(payload) {
  if (!payload || payload.userId === state.userId || payload.videoId !== state.youtubeVideoId ||
      !state.youtubePlayerReady || state.youtubePlaybackOwner !== state.userId ||
      state.role !== "teacher") return;
  const ownerReceivedAt = Date.now();
  const ownerSentAt = Date.now();
  void broadcast("youtube-clock-sync-response", {
    userId: state.userId,
    role: state.role,
    videoId: state.youtubeVideoId,
    requestId: payload.requestId,
    clientSentAt: payload.clientSentAt,
    ownerReceivedAt,
    ownerSentAt
  }, { quiet: true });
}

function receiveYoutubeClockSync(payload) {
  if (!payload || payload.userId === state.userId || state.role !== "student" ||
      payload.videoId !== state.youtubeVideoId || state.youtubeClockSyncReady) return;
  const pending = state.youtubeClockSyncPending.get(payload.requestId);
  if (!pending || Number(payload.clientSentAt) !== pending.clientSentAt) return;
  state.youtubeClockSyncPending.delete(payload.requestId);

  const sample = getYouTubeClockSyncSample({
    clientSentAt: pending.clientSentAt,
    ownerReceivedAt: payload.ownerReceivedAt,
    ownerSentAt: payload.ownerSentAt,
    clientReceivedAt: Date.now(),
    clientElapsedMs: performance.now() - pending.clientSentMono
  });
  if (sample) {
    state.youtubeClockSyncSamples.push(sample);
    if (state.youtubeClockSyncSamples.length > YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT) {
      state.youtubeClockSyncSamples.shift();
    }
  }

  if (state.youtubeClockSyncSamples.length >= YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT) {
    finishYoutubeClockSync(state.youtubeVideoId);
  }
}

function applyRemoteYoutubePlayback(payload) {
  if (!payload || payload.userId === state.userId || payload.videoId !== state.youtubeVideoId) return;
  const sentAt = Number(payload.sentAt);
  if (!Number.isFinite(sentAt)) return;
  state.youtubePlaybackOwner = payload.userId;

  if (!state.youtubePlayerReady || !state.youtubePlayer ||
      (state.role === "student" && !state.youtubeClockSyncReady)) {
    // Hold initial snapshots until the student has calibrated the two device clocks.
    const pendingSentAt = Number(state.pendingYoutubePlayback?.sentAt) || 0;
    if (sentAt > pendingSentAt) state.pendingYoutubePlayback = payload;
    return;
  }
  if (sentAt <= state.youtubeRemoteSentAt) return;
  state.youtubeRemoteSentAt = sentAt;

  const player = state.youtubePlayer;
  const plan = getYouTubePlaybackSyncPlan(payload, {
    now: Date.now(),
    currentTime: Math.max(0, Number(player.getCurrentTime?.()) || 0),
    localState: youtubePlayerState(),
    clockOffsetMs: state.youtubeClockOffsetMs
  });
  if (!plan) return;
  state.youtubeSuppressUntil = Date.now() + 1800;

  try {
    // Pause first, then seek after the iframe has applied the pause command.
    if (plan.shouldPause) player.pauseVideo();
    if (plan.shouldSeek) {
      if (plan.shouldPause && plan.remoteState !== 1) {
        workspaceTimeout(() => {
          if (!state.destroyed && state.youtubePlayer === player) player.seekTo(plan.targetTime, true);
        }, 100);
      } else {
        player.seekTo(plan.targetTime, true);
      }
    }
    if (plan.shouldPlay) player.playVideo();
  } catch (error) {
    console.warn("Could not synchronize YouTube playback", {
      message: error?.message || "Unknown error"
    });
  }
}

async function initializeYouTubePlayer(frame, videoId) {
  clearYouTubePlayer();
  state.youtubeVideoId = videoId;
  const YT = await loadYouTubeIframeApi();
  if (state.destroyed || state.youtubeVideoId !== videoId) return false;

  return await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    try {
      state.youtubePlayer = new YT.Player(frame.id, {
        events: {
          onReady: (event) => {
            if (state.destroyed || state.youtubeVideoId !== videoId) { event.target.destroy?.(); finish(false); return; }
            state.youtubePlayer = event.target;
            state.youtubePlayerReady = true;
            // Keep all-system echo cancellation prepared while this shared player is loaded,
            // including the short interval between a Play click and YouTube's PLAYING event.
            setLocalPlaybackAudioActive("youtube:" + videoId, true);
            $("studio-link-status").textContent = state.role === "teacher"
              ? "YouTube er klar. Avspillingen synkroniseres med eleven."
              : "YouTube er klar. Avspillingen synkroniseres med læreren.";
            startYoutubePlaybackHeartbeat();
            if (state.role === "student" && state.youtubePlaybackOwner !== state.userId) {
              // Calibrate Windows/Mac wall-clock offset before applying the first playback timestamp.
              requestYoutubeClockSync(videoId);
            } else if (state.youtubePlaybackOwner === state.userId) {
              publishYoutubePlayback();
            }
            finish(true);
          },
          onStateChange: (event) => {
            if (event.data === 1) {
              // Do not drop echo cancellation on pause; the shared player may resume immediately.
              setLocalPlaybackAudioActive("youtube:" + videoId, true);
            }
            if (Date.now() < state.youtubeSuppressUntil) return;
            if ([0, 1, 2].includes(event.data)) {
              publishYoutubePlayback();
            } else if (event.data === 3) {
              workspaceTimeout(publishYoutubePlayback, 350);
            }
          },
          onError: (event) => {
            const message = [101, 150].includes(event.data)
              ? "Eieren av videoen har deaktivert innebygd avspilling. Bruk «Åpne i ny fane» eller velg en video som tillater innebygging."
              : event.data === 153
                ? "YouTube krever identifikasjon av nettstedet. Kontroller nettstedets referrer-innstillinger."
                : "YouTube kunne ikke spille av denne videoen.";
            $("studio-link-status").textContent = message;
            setStatus(message, "warning");
            finish(false);
          },
          onAutoplayBlocked: () => {
            $("studio-link-status").textContent = "Trykk én gang på avspilling i denne nettleseren for å tillate synkronisert avspilling.";
          }
        }
      });
    } catch (error) {
      reject(error);
    }
  });
}

function isValidPianoNote(value) {
  const note = Number(value);
  return Number.isInteger(note) && note >= 21 && note <= 108;
}

function clearRemoteNotesForUser(userId) {
  if (!userId || userId === state.userId) return;
  const prefix = `${userId}:`;
  const changedNotes = new Set();

  for (const key of [...state.remoteVisualNotes]) {
    if (!key.startsWith(prefix)) continue;
    const note = Number(key.slice(prefix.length));
    state.remoteVisualNotes.delete(key);
    if (isValidPianoNote(note)) changedNotes.add(note);
  }

  for (const key of [...state.activeNotes.keys()]) {
    if (!key.startsWith(prefix)) continue;
    const note = Number(key.slice(prefix.length));
    releaseNote(note, userId);
    if (isValidPianoNote(note)) changedNotes.add(note);
  }

  for (const note of changedNotes) syncPressedKey(note);
}

function clearRemoteUserState(userId) {
  if (!userId || userId === state.userId) return;
  clearRemoteNotesForUser(userId);
  let changed = false;
  for (const [strokeId, stroke] of state.remoteActiveStrokes) {
    if (stroke?.user_id !== userId) continue;
    state.remoteActiveStrokes.delete(strokeId);
    changed = true;
  }
  if (changed) redrawAnnotations();
}

function clearAllRemoteWorkspaceState() {
  const userIds = new Set();
  for (const key of state.remoteVisualNotes) userIds.add(key.slice(0, key.lastIndexOf(":")));
  for (const key of state.activeNotes.keys()) {
    const userId = key.slice(0, key.lastIndexOf(":"));
    if (userId !== state.userId) userIds.add(userId);
  }
  for (const stroke of state.remoteActiveStrokes.values()) {
    if (stroke?.user_id && stroke.user_id !== state.userId) userIds.add(stroke.user_id);
  }
  for (const userId of userIds) clearRemoteUserState(userId);
}

function reconcileWorkspacePresence() {
  if (!state.channel || state.destroyed) return;
  const presenceState = state.channel.presenceState?.() || {};
  const presences = Object.values(presenceState).flat().filter((presence) =>
    validWorkspacePresence(presence,state.userId,state.remoteId,state.remoteRole)
  );
  const remotePresences = presences.filter((presence) => presence.userId !== state.userId);
  const onlineUserIds = new Set(remotePresences.map((presence) => presence.userId));
  const knownRemoteIds = new Set();

  for (const key of state.remoteVisualNotes) knownRemoteIds.add(key.slice(0, key.lastIndexOf(":")));
  for (const key of state.activeNotes.keys()) {
    const userId = key.slice(0, key.lastIndexOf(":"));
    if (userId !== state.userId) knownRemoteIds.add(userId);
  }
  for (const stroke of state.remoteActiveStrokes.values()) {
    if (stroke?.user_id && stroke.user_id !== state.userId) knownRemoteIds.add(stroke.user_id);
  }

  for (const userId of knownRemoteIds) {
    if (!onlineUserIds.has(userId)) clearRemoteUserState(userId);
  }

  const teacherPresent = remotePresences.some((presence) => presence.role === "teacher");
  window.dispatchEvent(new CustomEvent("lesson-teacher-presence", {
    detail: { present: teacherPresent }
  }));

  const counterpart = remotePresences
    .filter((presence) =>
      (state.role === "teacher" && presence.role === "student") ||
      (state.role === "student" && presence.role === "teacher")
    )
    .sort((a, b) =>
      Math.max(Number(a.layoutUpdatedAt) || 0, Number(a.modeUpdatedAt) || 0) -
      Math.max(Number(b.layoutUpdatedAt) || 0, Number(b.modeUpdatedAt) || 0)
    )
    .at(-1) || null;
  const previousRemotePianoAudioViaMeeting = state.remotePianoAudioViaMeeting;
  // Audio routing is negotiated per sender: legacy/mixed peers send piano in Jitsi;
  // separate-mode peers send voice in Jitsi and piano notes over Realtime.
  state.remotePianoAudioViaMeeting = counterpart
    ? counterpart.audioMode !== "separate"
    : null;
  window.dispatchEvent(new CustomEvent("lesson-remote-audio-mode", {
    detail: { pianoViaMeeting: state.remotePianoAudioViaMeeting }
  }));
  if (counterpart && previousRemotePianoAudioViaMeeting !== state.remotePianoAudioViaMeeting &&
      state.remotePianoAudioViaMeeting === false) {
    void requestPianoState();
  }
  if (!counterpart) {
    setStatus(
      state.role === "teacher" ? "SANNTID TILKOBLET · VENTER PÅ ELEV" : "SANNTID TILKOBLET · VENTER PÅ LÆRER",
      "info"
    );
  } else {
    setStatus("LÆRER OG ELEV ER SYNKRONISERT", "success");
  }

  if (counterpart) {
    layoutSync?.receive(counterpart.layout, Number(counterpart.layoutUpdatedAt));
    const legacyLayout = WORKSPACE_MODE_LAYOUTS[counterpart.mode];
    if (legacyLayout) layoutSync?.receive(legacyLayout, Number(counterpart.modeUpdatedAt));
  }
}

async function trackWorkspacePresence() {
  if (!state.channel || !state.connected || state.destroyed || !state.userId) return;
  const result = await state.channel.track({
    userId: state.userId,
    role: state.role,
    audioMode: state.audioMode,
    mode: state.currentMode,
    modeUpdatedAt: state.modeUpdatedAt,
    layout: state.currentLayout,
    layoutUpdatedAt: state.layoutUpdatedAt
  });
  if (result !== "ok") throw new Error("Could not publish lesson presence.");
}

async function sendPianoState() {
  if (!state.channel || !state.connected || state.destroyed) return;
  const notes = [...state.locallyHeldNotes].filter(isValidPianoNote);
  try {
    await state.channel.send({
      type: "broadcast",
      event: "piano-state",
      payload: { userId: state.userId, notes }
    });
  } catch (error) {
    console.warn("Could not synchronize held piano keys", { message: error?.message || "Unknown error" });
  }
}

async function requestPianoState() {
  if (!state.channel || !state.connected || state.destroyed) return;
  try {
    await state.channel.send({
      type: "broadcast",
      event: "piano-state-request",
      payload: { userId: state.userId }
    });
  } catch (error) {
    console.warn("Could not request piano state", { message: error?.message || "Unknown error" });
  }
}

function applyRemotePianoState(userId, notes) {
  if (!userId || userId === state.userId || !Array.isArray(notes)) return;
  clearRemoteNotesForUser(userId);
  for (const value of new Set(notes.map(Number))) {
    if (!isValidPianoNote(value)) continue;
    if (state.remotePianoAudioViaMeeting === true || state.remotePianoAudioViaMeeting === null) {
      setRemoteNoteVisual(value, userId, true);
    } else {
      playRemoteNote(value, userId);
    }
  }
}

async function connectWorkspaceChannel() {
  await supabase.realtime.setAuth();
  if (state.destroyed) return false;
  const channel = supabase.channel(`lesson-workspace:${state.lessonId}`, {
    config: {
      private: true,
      broadcast: { self: false, ack: true }
    }
  });

  channel
    .on("broadcast", { event: "piano-note-on" }, incoming("piano-note-on", (message) => {
      const payload = channelPayload(message);
      if (payload.userId && payload.userId !== state.userId && isValidPianoNote(payload.midi)) {
        if (state.remotePianoAudioViaMeeting === true || state.remotePianoAudioViaMeeting === null) {
          setRemoteNoteVisual(payload.midi, payload.userId, true);
        } else {
          playRemoteNote(payload.midi, payload.userId, payload.velocity);
        }
        if(payload.input==="midi")revealMidiKey(payload.midi);
      }
    }))
    .on("broadcast", { event: "piano-note-off" }, incoming("piano-note-off", (message) => {
      const payload = channelPayload(message);
      if (payload.userId && payload.userId !== state.userId && isValidPianoNote(payload.midi)) {
        if (state.remotePianoAudioViaMeeting === true || state.remotePianoAudioViaMeeting === null) {
          setRemoteNoteVisual(payload.midi, payload.userId, false);
        } else {
          releaseNote(payload.midi, payload.userId);
        }
      }
    }))
    .on("broadcast", { event: "piano-latency-ping" }, incoming("piano-latency-ping", async (message) => {
      const payload = channelPayload(message);
      await broadcast("piano-latency-pong", { userId: state.userId, pingId: payload.pingId }, { quiet: true });
    }))
    .on("broadcast", { event: "piano-latency-pong" }, incoming("piano-latency-pong", (message) => {
      recordMidiLatencyPong(channelPayload(message));
    }))
    .on("broadcast", { event: "piano-state-request" }, incoming("piano-state-request", (message) => {
      const payload = channelPayload(message);
      if (payload.userId && payload.userId !== state.userId) sendPianoState();
    }))
    .on("broadcast", { event: "piano-state" }, incoming("piano-state", (message) => {
      const payload = channelPayload(message);
      if (payload.userId && payload.userId !== state.userId) {
        applyRemotePianoState(payload.userId, payload.notes);
      }
    }))
    .on("broadcast", { event: "workspace-mode" }, incoming("workspace-mode", (message) => {
      const payload = channelPayload(message);
      layoutSync?.receive(WORKSPACE_MODE_LAYOUTS[payload.mode], payload.modeUpdatedAt);
      if (payload.mode === "pdf") {
        void broadcast("pdf-state-request", { userId: state.userId, role: state.role }, { quiet: true });
      }
    }))
    .on("broadcast", { event: "workspace-layout" }, incoming("workspace-layout", (message) => {
      const payload = channelPayload(message);
      layoutSync?.receive(payload.layout, payload.layoutUpdatedAt);
    }))
    .on("broadcast", { event: "workspace-state-request" }, incoming("workspace-state-request", () => {
      layoutSync?.publishCurrent();
    }))
    .on("broadcast", { event: "materials-refresh" }, incoming("materials-refresh", scheduleMaterialRefresh))
    .on("postgres_changes", { event: "*", schema: "public", table: "classroom_materials", filter: "studio_id=eq." + state.roomData.studio_id }, scheduleMaterialRefresh)
    .on("postgres_changes", { event: "*", schema: "public", table: "classroom_material_assignments", filter: "studio_id=eq." + state.roomData.studio_id }, scheduleMaterialRefresh)
    .on("broadcast", { event: "material-file-open" }, incoming("material-file-open", async (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || !["teacher", "student"].includes(payload.role)) return;
      let material = state.materials.find((item) => item.id === payload.materialId);
      if (!material) {
        await loadAvailableMaterials();
        material = state.materials.find((item) => item.id === payload.materialId);
      }
      if (!material) { setStatus("Denne filen er ikke tilgjengelig for elevkontoen.", "warning"); return; }
      try {
        if (state.currentLayout !== "materials") {
          window.dispatchEvent(new CustomEvent("lesson-workspace-layout", { detail: { layout: "materials" } }));
        }
        await openStoredMaterialPreview(material, { announce: false });
      } catch (error) {
        console.warn("Could not open shared lesson media", error);
        setStatus("Kunne ikke åpne den delte filen.", "error");
      }
    }))
    .on("broadcast", { event: "material-media-state" }, incoming("material-media-state", async (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || payload.role !== "teacher") return;
      await applyRemoteMaterialMediaState(payload);
    }))
    .on("broadcast", { event: "material-media-ready" }, incoming("material-media-ready", async (message) => {
      const payload = channelPayload(message);
      if (state.role !== "teacher" || payload.userId === state.userId || payload.role !== "student" ||
          payload.materialId !== state.activeMediaId) return;
      await broadcastMaterialMediaState();
    }))
    .on("broadcast", { event: "pdf-state-request" }, incoming("pdf-state-request", async () => {
      if (!state.activePdfMaterial?.id || !state.pdf || state.pdfOpening) return;
      await broadcast("pdf-state", {
        materialId: state.activePdfMaterial.id,
        pageNumber: state.pageNumber,
        userId: state.userId,
        role: state.role
      }, { quiet: true });
    }))
    .on("broadcast", { event: "pdf-state" }, incoming("pdf-state", async (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId) return;
      let material = state.materials.find(item => item.id === payload.materialId);
      if (!material) {
        await loadAvailableMaterials();
        material = state.materials.find(item => item.id === payload.materialId);
      }
      if (!material || !isPdfMaterial(material)) return;
      try {
        await openMaterial(material, { announce: false, pageNumber: payload.pageNumber || 1 });
      } catch (error) {
        console.warn("Could not restore shared lesson PDF", error);
      }
    }))
    .on("broadcast", { event: "pdf-open" }, incoming("pdf-open", async (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId) return;
      // The layout broadcast controls visibility. A PDF message must not replace a combined preset.
      let material = state.materials.find((item) => item.id === payload.materialId);
      if (!material) {
        await loadAvailableMaterials();
        material = state.materials.find((item) => item.id === payload.materialId);
      }
      if (!material) { setStatus("Notene er ikke delt med denne elevkontoen.", "warning"); return; }
      try {
        await openMaterial(material, { announce: false, pageNumber: payload.pageNumber || 1 });
      } catch (error) {
        console.error("Could not open shared lesson PDF", error);
        setStatus("Kunne ikke åpne den delte PDF-filen.", "error");
      }
    }))
    .on("broadcast", { event: "pdf-page" }, incoming("pdf-page", async (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || payload.materialId !== state.activePdfMaterial?.id) return;
      const page = Number(payload.pageNumber);
      if (Number.isInteger(page) && state.pdf && page >= 1 && page <= state.pdf.numPages) {
        await renderPage(page, { announce: false });
      }
    }))
    .on("broadcast", { event: "pdf-stroke" }, incoming("pdf-stroke", (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || payload.materialId !== state.activePdfMaterial?.id ||
          Number(payload.pageNumber) !== state.pageNumber || !payload.stroke) return;
      state.remoteActiveStrokes.delete(payload.stroke.id);
      if (!state.strokes.some((stroke) => stroke.id === payload.stroke.id)) {
        state.strokes.push(payload.stroke);
        redrawAnnotations();
      }
    }))
    .on("broadcast", { event: "pdf-stroke-preview" }, incoming("pdf-stroke-preview", (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || payload.materialId !== state.activePdfMaterial?.id ||
          Number(payload.pageNumber) !== state.pageNumber || !payload.stroke) return;
      if (!state.remoteActiveStrokes.has(payload.stroke.id) && state.remoteActiveStrokes.size >= 16) return;
      state.remoteActiveStrokes.set(payload.stroke.id, payload.stroke);
      redrawAnnotations();
    }))
    .on("broadcast", { event: "pdf-clear-page" }, incoming("pdf-clear-page", (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || payload.materialId !== state.activePdfMaterial?.id ||
          Number(payload.pageNumber) !== state.pageNumber) return;
      state.remoteActiveStrokes.clear();
      loadPageStrokes().catch(error => console.warn("Annotation refresh failed",error?.message));
      setStatus("Læreren har ryddet siden.", "success");
    }))
    .on("broadcast", { event: "youtube-playback" }, incoming("youtube-playback", (message) => {
      const payload = channelPayload(message);
      if (payload.userId !== state.userId) applyRemoteYoutubePlayback(payload);
    }))
    .on("broadcast", { event: "youtube-clock-sync-request" }, incoming("youtube-clock-sync-request", (message) => {
      replyYoutubeClockSync(channelPayload(message));
    }))
    .on("broadcast", { event: "youtube-clock-sync-response" }, incoming("youtube-clock-sync-response", (message) => {
      receiveYoutubeClockSync(channelPayload(message));
    }))
    .on("broadcast", { event: "youtube-state-request" }, incoming("youtube-state-request", (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || !state.currentResourceUrl || !hasVideoResourcePane()) return;
      // A student that has finished loading the same video asks only for a fresh clock snapshot.
      if (payload.videoId && payload.videoId === state.youtubeVideoId) {
        if (state.youtubePlayerReady) publishYoutubePlayback();
        return;
      }
      broadcast("resource-link", {
        url: state.currentResourceUrl,
        userId: state.userId,
        role: state.role,
        materialId: state.activeMaterial?.resource_type === "link" ? state.activeMaterial.id : null
      });
      workspaceTimeout(publishYoutubePlayback, 300);
    }))
    .on("broadcast", { event: "resource-link" }, incoming("resource-link", (message) => {
      const payload = channelPayload(message);
      if (payload.userId === state.userId || !payload.url) return;
      // Layout messages govern visibility; a resource state reply must not open a tool on entry.
      let resolved;
      try { resolved = resolveLessonVideoEmbed(payload.url); } catch { return; }
      if (!hasVideoResourcePane() && state.role === "teacher") return;
      state.youtubePlaybackOwner = payload.userId || null;
      if (resolved.type === "youtube" && state.currentResourceUrl === resolved.url &&
          state.youtubeVideoId === resolved.videoId) {
        // Do not destroy/recreate an already loaded iframe for a repeated state response.
        if (state.youtubePlayerReady) {
          if (state.role === "student" && !state.youtubeClockSyncReady) {
            requestYoutubeClockSync(resolved.videoId);
          } else {
            void broadcast("youtube-state-request", {
              userId: state.userId, role: state.role, videoId: resolved.videoId
            }, { quiet: true });
          }
        }
        return;
      }
      state.activeMaterial = payload.materialId
        ? (state.materials.find((item) => item.id === payload.materialId) || null)
        : null;
      renderRoomMaterialLibrary();
      applyResourceLink(payload.url, {
        announce: false,
        sourceUserId: payload.userId || null,
        materialId: payload.materialId || null
      });
    }))
    .on("presence", { event: "sync" }, reconcileWorkspacePresence)
    .on("presence", { event: "join" }, () => {
      reconcileWorkspacePresence();
      layoutSync?.publishCurrent();
    })
    .on("presence", { event: "leave" }, reconcileWorkspacePresence);

  state.channel = channel;
  listen(window, "offline", () => {
    if (state.destroyed) return;
    state.connected = false;
    state.channelStatus = "OFFLINE";
    layoutSync?.pause();
    window.dispatchEvent(new CustomEvent("lesson-workspace-sync-status", {
      detail: { connected: false, status: state.channelStatus }
    }));
    clearAllRemoteWorkspaceState();
    setStatus("Ingen internettforbindelse. Venter på at sanntidstilkoblingen gjenopprettes.", "warning");
  });
  listen(window, "online", () => {
    if (!state.destroyed && !state.connected) {
      setStatus("Internettforbindelsen er tilbake. Gjenoppretter sanntidssynkronisering …", "warning");
    }
  });
  return new Promise((resolve) => {
    let settled = false;
    const fallback = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      state.connected = false;
      state.channelStatus = "TIMED_OUT";
      layoutSync?.pause();
      window.dispatchEvent(new CustomEvent("lesson-workspace-sync-status", {
        detail: { connected: false, status: state.channelStatus }
      }));
      setStatus("Sanntid er ikke tilgjengelig akkurat nå. Materiallisten kan oppdateres manuelt ved å laste inn rommet på nytt.", "warning");
      resolve(false);
    }, 12000);

    channel.subscribe(createRealtimeStatusHandler({
      onConnected: () => {
      if (state.destroyed || state.channel !== channel) { window.clearTimeout(fallback); if (!settled) { settled=true; resolve(false); } return; }
      state.rateLimiter.reset();
      state.connected = true;
      if (state.audioMode === "separate") {
        window.clearInterval(state.midiLatencyTimer);
        void sendMidiLatencyPing();
        state.midiLatencyTimer = window.setInterval(() => { void sendMidiLatencyPing(); }, 5000);
      }
      state.channelStatus = "SUBSCRIBED";
      window.dispatchEvent(new CustomEvent("lesson-workspace-sync-status", {
        detail: { connected: true, status: state.channelStatus }
      }));
      loadAvailableMaterials().catch((error) => {
        console.warn("Lesson material refresh after realtime connection failed", { message: error?.message || "Unknown error" });
      });
      // One presence update per subscription. Rapid layout changes use Broadcast only.
      layoutSync?.resume();
      trackWorkspacePresence()
        .then(async () => {
          reconcileWorkspacePresence();
          await requestPianoState();
          await sendPianoState();
          await broadcast("pdf-state-request", { userId: state.userId, role: state.role }, { quiet: true });
          if (state.pdf && state.activePdfMaterial) await loadPageStrokes();
          await broadcast("youtube-state-request", { userId: state.userId, role: state.role });
        })
        .catch((presenceError) => {
          console.warn("Lesson presence could not be published", {
            message: presenceError?.message || "Unknown error"
          });
          setStatus("Sanntid er tilkoblet, men tilstedeværelsesstatus kunne ikke synkroniseres.", "warning");
        });
      if (!settled) {
        settled = true;
        window.clearTimeout(fallback);
        resolve(true);
      }
      },
      onDisconnected: ({ status, error }) => {
      if (state.destroyed || state.channel !== channel) { window.clearTimeout(fallback); if (!settled) { settled=true; resolve(false); } return; }
      state.connected = false;
      window.clearInterval(state.midiLatencyTimer);
      state.midiLatencyTimer = 0;
      state.pendingMidiPings.clear();
      state.channelStatus = status;
      layoutSync?.pause();
      window.dispatchEvent(new CustomEvent("lesson-workspace-sync-status", {
        detail: { connected: false, status }
      }));
      clearAllRemoteWorkspaceState();
      setStatus(error?.message || "Mistet sanntidstilkoblingen.", "warning");
      if (!settled) {
        settled = true;
        window.clearTimeout(fallback);
        resolve(false);
      }
      }
    }));
  });
}



function isPdfMaterial(material) {
  return Boolean(material?.storage_path) && (
    material.mime_type === "application/pdf" || /\.pdf$/i.test(material.file_name || "")
  );
}

function materialSubjectLabel(material) {
  return material.subject === "piano" ? "Piano" : material.subject === "voice" ? "Vokal" : "Musikk";
}

function materialDateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("no-NO", { day: "numeric", month: "short" });
}

function renderRoomMaterialLibrary() {
  const host = $("studio-material-library-list");
  const empty = $("studio-material-library-empty");
  const count = $("studio-library-count");
  if (!host || !empty || !count) return;

  count.textContent = state.materials.length + " RESSURSER";
  empty.hidden = state.materials.length > 0;

  host.innerHTML = state.materials.map((material) => {
    const fromStudent = material.uploader_role === "student";
    const isPdf = isPdfMaterial(material);
    const isLink = material.resource_type === "link" && Boolean(material.external_url);
    const isPreviewable = isPdf || isLink || ["audio", "video", "image"].includes(material.resource_type);
    const typeLabel = materialTypeLabel(material.resource_type);
    const sizeLabel = Number(material.file_size_bytes) > 0
      ? formatMaterialSize(material.file_size_bytes)
      : (isLink ? "Ekstern lenke" : "Fil");
    const statusLabel = fromStudent
      ? (material.reviewed_at ? "GJENNOMGÅTT" : "NY INNSENDING")
      : (material.is_published ? "PUBLISERT" : "UTKAST");
    const originLabel = fromStudent ? "Elevens innsending" : "Delt av lærer";
    const active = state.activeMaterial?.id === material.id || state.activePdfMaterial?.id === material.id;
    return `
      <button type="button" class="studio-material-item${active ? " is-active" : ""}"
        role="listitem" data-room-material-open="${escapeMaterialHtml(material.id)}"
        aria-current="${active ? "true" : "false"}">
        <span class="studio-material-item-icon">${materialIcon(material.resource_type, material.subject, material.external_url)}</span>
        <span class="studio-material-item-copy">
          <strong>${escapeMaterialHtml(material.title || material.file_name || "Uten tittel")}</strong>
          <small>${escapeMaterialHtml(materialSubjectLabel(material))} · ${escapeMaterialHtml(typeLabel)} · ${escapeMaterialHtml(sizeLabel)} · ${escapeMaterialHtml(materialDateLabel(material.created_at))}</small>
        </span>
        <span class="studio-material-item-side">
          <small>${escapeMaterialHtml(statusLabel)}</small>
          <b>${isPreviewable ? "ÅPNE" : "LAST NED"}</b>
          <em>${escapeMaterialHtml(originLabel)}</em>
        </span>
      </button>`;
  }).join("");
}


async function loadAvailableMaterials() {
  const select = $("studio-material-select");
  const studentProfileId = state.roomData?.student_profile_id;
  const studioId = state.roomData?.studio_id;
  if (!studentProfileId || !studioId) {
    state.materials = [];
    renderScoreLibrary(document,[]);
    $("studio-empty-message").textContent = "Kunne ikke finne elevens materialbibliotek for denne timen.";
    renderRoomMaterialLibrary();
    return;
  }

  const [allMaterials, assignmentRows] = await Promise.all([
    readPages(() => supabase.from("classroom_materials")
      .select("id, studio_id, student_profile_id, uploaded_by, uploader_role, title, description, subject, category, file_name, mime_type, file_size_bytes, resource_type, storage_path, external_url, is_published, share_with_all, reviewed_at, created_at, updated_at")
      .eq("studio_id", studioId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true }), 500),
    readPages(() => supabase.from("classroom_material_assignments")
      .select("material_id, student_profile_id")
      .eq("studio_id", studioId)
      .eq("student_profile_id", studentProfileId)
      .order("material_id", { ascending: true }), 500)
  ]);

  const assignedIds = new Set(assignmentRows.map((row) => row.material_id));
  state.materials = allMaterials.filter((material) => state.role === "teacher"
    ? (material.uploader_role === "student"
      ? material.student_profile_id === studentProfileId
      : material.share_with_all || assignedIds.has(material.id))
    : (material.uploader_role === "student"
      ? material.student_profile_id === studentProfileId
      : material.is_published && (material.share_with_all || assignedIds.has(material.id)))
  ).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const pdfMaterials = state.materials.filter(isPdfMaterial);
  renderScoreLibrary(document,pdfMaterials,state.activePdfMaterial?.id,state.pdfPendingId);
  if($("studio-open-pdf")) $("studio-open-pdf").disabled=!select.value;
  if(pdfMaterials.length) $("studio-empty-message").textContent="Velg noter fra biblioteket.";
  if (!pdfMaterials.length) {
    $("studio-empty-message").textContent = state.role === "teacher"
      ? "Det finnes ingen PDF-noter i elevens bibliotek ennå. Alle filtypene vises i Materiell."
      : "Læreren har ikke delt PDF-noter med deg ennå. Se alle tilgjengelige ressurser under Materiell.";
  }
  renderRoomMaterialLibrary();

  if (state.activeMaterial?.id) {
    state.activeMaterial = state.materials.find((item) => item.id === state.activeMaterial.id) || null;
  }
  if(state.activePdfMaterial?.id && !state.pdfOpening){
    const current=pdfMaterials.find(item=>item.id===state.activePdfMaterial.id);
    if(current)state.activePdfMaterial=current;
    else{
      state.renderVersion++;state.renderTask?.cancel?.();
      const previous=state.pdf;state.pdf=null;state.activePdfMaterial=null;state.strokes=[];state.activeStroke=null;state.remoteActiveStrokes.clear();
      $("studio-pdf-page-shell").hidden=true;$("studio-score-empty").hidden=false;
      $("studio-pdf-viewport").scrollTop=0;setPageLabel();
      if(previous)await previous.destroy().catch(()=>{});
    }
  }
}

function scheduleMaterialRefresh() {
  window.clearTimeout(state.materialRefreshTimer);
  state.materialRefreshTimer = window.setTimeout(() => {
    loadAvailableMaterials().catch((error) => {
      console.warn("Lesson material library refresh failed", { message: error?.message || "Unknown error" });
    });
  }, 180);
}

function clearStoredMaterialPreview() {
  if (state.activeMediaId) setLocalPlaybackAudioActive("material:" + state.activeMediaId, false);
  if (state.activeFileUrl) URL.revokeObjectURL(state.activeFileUrl);
  state.activeFileUrl = "";
  state.activeMediaId = null;
  state.mediaLastBroadcastAt = 0;
  const wrap = $("studio-material-preview-wrap");
  const content = $("studio-material-preview-content");
  if (wrap) wrap.hidden = true;
  if (content) content.replaceChildren();
}

async function broadcastMaterialMediaState() {
  if (state.role !== "teacher" || !state.activeMediaId || !state.channel) return;
  const media = $("studio-material-preview-content")?.querySelector("audio,video");
  if (!media) return;
  await broadcast("material-media-state", {
    materialId: state.activeMediaId,
    currentTime: Number(media.currentTime) || 0,
    paused: Boolean(media.paused),
    userId: state.userId,
    role: state.role
  });
}

function attachMaterialMediaSync(media, materialId) {
  const sourceId = "material:" + materialId;
  const updateLocalPlaybackAudio = () => {
    setLocalPlaybackAudioActive(sourceId, !media.paused && !media.ended);
  };
  listen(media, "play", updateLocalPlaybackAudio);
  listen(media, "pause", updateLocalPlaybackAudio);
  listen(media, "ended", updateLocalPlaybackAudio);
  listen(media, "emptied", updateLocalPlaybackAudio);
  updateLocalPlaybackAudio();

  if (state.role !== "teacher") {
    media.controls = false;
    return;
  }
  media.controls = true;
  const publish = () => {
    if (state.activeMediaId !== materialId) return;
    broadcastMaterialMediaState().catch(() => {});
  };
  listen(media,"play", publish);
  listen(media,"pause", publish);
  listen(media,"seeked", publish);
  listen(media,"timeupdate", () => {
    const now = Date.now();
    if (now - state.mediaLastBroadcastAt < MATERIAL_SYNC_INTERVAL_MS) return;
    state.mediaLastBroadcastAt = now;
    publish();
  });
}

async function applyRemoteMaterialMediaState(payload) {
  if (payload.userId === state.userId || payload.materialId !== state.activeMediaId) return;
  const media = $("studio-material-preview-content")?.querySelector("audio,video");
  if (!media) return;
  const currentTime = Math.max(0, Number(payload.currentTime) || 0);
  if (Number.isFinite(currentTime) && Math.abs(media.currentTime - currentTime) > MATERIAL_SYNC_DRIFT_THRESHOLD_SECONDS) {
    try { media.currentTime = currentTime; } catch { /* Metadata may not be ready yet. */ }
  }
  if (payload.paused) {
    if (!media.paused) media.pause();
  } else if (media.paused) {
    await media.play().catch(() => {
      const status = $("studio-link-status");
      if (status) status.textContent = "Trykk på avspilling for å aktivere lyd i nettleseren.";
    });
  }
}

async function openStoredMaterialPreview(material, { announce = true } = {}) {
  if (!material?.storage_path) throw new Error("Denne ressursen har ingen lagret fil.");
  const type = material.resource_type;
  if (!["audio", "video", "image"].includes(type)) {
    await downloadMaterialFile(material.storage_path, material.file_name || material.title || "Melody-Voice-material");
    setStatus("Filen er lastet ned.", "success");
    return true;
  }

  setStatus("Henter ressursen fra elevens bibliotek …");
  const { data: file, error } = await supabase.storage.from(MATERIAL_BUCKET).download(material.storage_path);
  if (error) throw error;
  if (!file) throw new Error("Filen ble ikke funnet i elevens bibliotek.");

  clearStoredMaterialPreview();
  clearExternalResourceState();

  const url = URL.createObjectURL(file);
  state.activeFileUrl = url;
  state.activeMediaId = material.id;
  state.activeMaterial = material;
  $("studio-material-preview-title").textContent = material.title || material.file_name || "Undervisningsmateriell";
  $("studio-material-preview-type").textContent = materialTypeLabel(type);
  const content = $("studio-material-preview-content");
  content.replaceChildren();

  let preview;
  if (type === "image") {
    preview = document.createElement("img");
    preview.alt = material.title || material.file_name || "Undervisningsbilde";
    preview.src = url;
  } else {
    preview = document.createElement(type === "audio" ? "audio" : "video");
    preview.preload = "metadata";
    preview.playsInline = true;
    preview.src = url;
    attachMaterialMediaSync(preview, material.id);
  }
  content.append(preview);
  $("studio-material-preview-wrap").hidden = false;
  $("studio-link-empty").hidden = true;

  if (announce) {
    await broadcast("material-file-open", { materialId: material.id, userId: state.userId, role: state.role });
  } else if (state.role === "student") {
    await broadcast("material-media-ready", { materialId: material.id, userId: state.userId, role: state.role });
  }
  setStatus("Ressursen er åpnet i undervisningsrommet.", "success");
  return true;
}

async function openRoomMaterial(material, { announce = true } = {}) {
  if (!material) return false;
  if (isPdfMaterial(material)) {
    if (!hasNotesPane()) window.dispatchEvent(new CustomEvent("lesson-workspace-mode", { detail: { mode: "pdf" } }));
    $("studio-material-select").value = material.id;
    await openMaterial(material, { announce });
    return true;
  }

  state.activeMaterial = material;
  renderRoomMaterialLibrary();
  if (material.resource_type === "link" && material.external_url) {
    clearStoredMaterialPreview();
    if (state.currentLayout !== "video-resource") window.dispatchEvent(new CustomEvent("lesson-workspace-mode", { detail: { mode: "link" } }));
    return applyResourceLink(material.external_url, { announce, materialId: material.id });
  }

  if (material.storage_path && ["audio", "video", "image"].includes(material.resource_type)) {
    if (state.currentLayout !== "materials") window.dispatchEvent(new CustomEvent("lesson-workspace-layout", { detail: { layout: "materials" } }));
    return openStoredMaterialPreview(material, { announce });
  }

  if (material.storage_path) {
    await downloadMaterialFile(material.storage_path, material.file_name || material.title || "Melody-Voice-material");
    setStatus("Filen er lastet ned til enheten din.", "success");
    return true;
  }

  setStatus("Denne ressursen har ingen tilgjengelig fil eller lenke.", "warning");
  return false;
}

async function uploadPdfToStudentLibrary(file) {
  if (state.role !== "teacher") throw new Error("Bare læreren kan legge til noter fra undervisningsrommet.");
  const studentProfileId = state.roomData?.student_profile_id;
  if (!studentProfileId) throw new Error("Kunne ikke finne elevprofilen for denne timen.");
  const details = inspectMaterialFile(file);
  if (details.mimeType !== "application/pdf") throw new Error("Velg en PDF-fil.");
  const materialId = createMaterialId();
  const storagePath = makeMaterialStoragePath(state.roomData.studio_id, materialId, details);
  const subject = String(state.roomData.subject || "").toLowerCase().includes("piano") ? "piano" : "voice";
  const item = { id: materialId, studio_id: state.roomData.studio_id, student_profile_id: null, uploaded_by: state.userId, uploader_role: "teacher", title: file.name.replace(/\.pdf$/i, "") || "Nye noter", description: "Lagt til fra undervisningsrommet.", subject, category: "Noter", resource_type: "document", file_name: file.name, mime_type: "application/pdf", file_size_bytes: file.size, storage_path: storagePath, external_url: null, is_published: false, share_with_all: false };
  let rowCreated = false;
  try {
    const inserted = await supabase.from("classroom_materials").insert(item); if (inserted.error) throw inserted.error; rowCreated = true;
    await uploadMaterialFile(file, storagePath);
    const assigned = await supabase.from("classroom_material_assignments").insert([{ studio_id: state.roomData.studio_id, material_id: materialId, student_profile_id: studentProfileId }]); if (assigned.error) throw assigned.error;
    const published = await supabase.from("classroom_materials").update({ is_published: true, updated_at: new Date().toISOString() }).eq("id", materialId).eq("studio_id", state.roomData.studio_id); if (published.error) throw published.error;
  } catch (error) {
    if (rowCreated) { await supabase.from("classroom_material_assignments").delete().eq("material_id", materialId).eq("studio_id", state.roomData.studio_id); await supabase.storage.from(MATERIAL_BUCKET).remove([storagePath]).catch(() => {}); await supabase.from("classroom_materials").delete().eq("id", materialId).eq("studio_id", state.roomData.studio_id); }
    throw error;
  }
  await loadAvailableMaterials();
  const saved = state.materials.find((material) => material.id === materialId);
  if (!saved) throw new Error("Notene ble lagret, men kunne ikke vises i elevens bibliotek.");
  $("studio-material-select").value = materialId;
  await broadcast("materials-refresh", { userId: state.userId });
  await openMaterial(saved);
}
async function openMaterial(material, { announce = true, pageNumber = 1 } = {}) {
  if (!isPdfMaterial(material)) throw new Error("Denne ressursen har ingen PDF-fil.");
  if (state.destroyed) return false;
  const sequence=++state.pdfOpenSequence;
  state.pdfOpening=true;
  state.pdfPendingId=material.id;
  $("studio-material-select").value=material.id;
  setPageLabel();
  setStatus("Åpner noter …");
  const current=()=>!state.destroyed&&sequence===state.pdfOpenSequence;
  const previousPdf=state.pdf;
  let pdf;
  try {
    if(state.activeStroke) await finishStroke();
    if(!current())return false;
    const { data:file,error }=await supabase.storage.from(MATERIAL_BUCKET).download(material.storage_path);
    if(error)throw error;
    if(!file)throw new Error("PDF-filen ble ikke funnet.");
    if(!current())return false;
    const pdfjs=await getPdfJs();
    if(!current())return false;
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!current())return false;
    pdf=await pdfjs.getDocument({data:bytes,isEvalSupported:false,enableXfa:false}).promise;
    if(!current()){await pdf.destroy();return false;}
    state.renderVersion++;
    state.renderTask?.cancel?.();
    state.pdf=pdf;
    state.activePdfMaterial=material;
    state.strokes=[];
    state.remoteActiveStrokes.clear();
    state.pageNumber=Math.min(Math.max(1,Number(pageNumber)||1),pdf.numPages);
    if(previousPdf&&previousPdf!==pdf) await previousPdf.destroy().catch(()=>{});
    if(!current())return false;
    $("studio-active-file").textContent=material.title||material.file_name||"Noter";
    $("studio-score-empty").hidden=true;
    $("studio-pdf-page-shell").hidden=false;
    $("studio-pdf-viewport").scrollTop=0;
    await renderPage(state.pageNumber,{announce:false});
    if(!current())return false;
    renderRoomMaterialLibrary();
    if(announce)await broadcast("pdf-open",{materialId:material.id,pageNumber:state.pageNumber,userId:state.userId,role:state.role});
    if(current())setStatus("Notene er åpne for begge deltakerne.","success");
    return true;
  } catch(error){
    if(!current())return false;
    // An unsuccessful replacement must not leave a stale PDF linked to a new material.
    if(state.pdf===pdf && pdf){
      state.pdf=null;state.activePdfMaterial=null;state.strokes=[];
      $("studio-pdf-page-shell").hidden=true;$("studio-score-empty").hidden=false;
      await pdf.destroy().catch(()=>{});
    }
    throw error;
  } finally {
    if(current()){
      state.pdfOpening=false;state.pdfPendingId=null;
      $("studio-material-select").value=state.activePdfMaterial?.id||"";
      setPageLabel();
    }
  }
}

async function renderPage(pageNumber, { announce = false } = {}) {
  if (!state.pdf || state.destroyed) return;
  const version = ++state.renderVersion;
  state.remoteActiveStrokes.clear();
  state.renderTask?.cancel?.();
  const page = await state.pdf.getPage(pageNumber);
  if (version !== state.renderVersion) return;

  const canvas = $("studio-pdf-canvas");
  const overlay = $("studio-annotation-canvas");
  const viewportHost = $("studio-pdf-viewport");
  const baseViewport = page.getViewport({ scale: 1 });
  const availableWidth = Math.max(240, viewportHost.clientWidth - 28);
  const scale = Math.min(1.55, availableWidth / baseViewport.width);
  const viewport = page.getViewport({ scale });
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.floor(viewport.width);
  const height = Math.floor(viewport.height);

  for (const target of [canvas, overlay]) {
    target.width = Math.ceil(width * pixelRatio);
    target.height = Math.ceil(height * pixelRatio);
    target.style.width = `${width}px`;
    target.style.height = `${height}px`;
  }

  const context = canvas.getContext("2d", { alpha: false });
  state.renderTask = page.render({
    canvasContext: context,
    viewport,
    transform: [pixelRatio, 0, 0, pixelRatio, 0, 0]
  });
  try { await state.renderTask.promise; } catch(error) { if(version!==state.renderVersion || state.destroyed) return; throw error; }
  if (version !== state.renderVersion) return;

  state.pageNumber = pageNumber;
  setPageLabel();
  await loadPageStrokes();
  if (state.destroyed || version !== state.renderVersion || !state.activePdfMaterial) return;
  if (announce) {
    await broadcast("pdf-page", {
      materialId: state.activePdfMaterial.id,
      pageNumber,
      userId: state.userId
    });
  }
}

let strokeLoadSequence = 0;
async function loadPageStrokes() {
  if (!state.activePdfMaterial || state.destroyed) return;
  const sequence = ++strokeLoadSequence;
  const materialId = state.activePdfMaterial.id;
  const pageNumber = state.pageNumber;
  const data = await readPages(() => supabase
    .from("lesson_workspace_strokes")
    .select("id, lesson_id, material_id, page_number, user_id, tool, color, size, points, created_at")
    .eq("lesson_id", state.lessonId)
    .eq("material_id", materialId)
    .eq("page_number", pageNumber)
    .order("created_at", { ascending: true }).order("id"));
  if (state.destroyed || sequence !== strokeLoadSequence ||
      state.activePdfMaterial?.id !== materialId || state.pageNumber !== pageNumber) return;
  state.strokes = data;
  redrawAnnotations();
}

function redrawAnnotations() {
  const canvas = $("studio-annotation-canvas");
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;
  const width = Number.parseFloat(canvas.style.width) || canvas.clientWidth;
  const height = Number.parseFloat(canvas.style.height) || canvas.clientHeight;
  const pixelRatio = canvas.width / Math.max(width, 1);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  for (const stroke of state.strokes) drawStroke(context, width, height, stroke);
  for (const stroke of state.remoteActiveStrokes.values()) drawStroke(context, width, height, stroke);
  if (state.activeStroke) drawStroke(context, width, height, state.activeStroke);
}

function drawStroke(context, width, height, stroke) {
  const points = Array.isArray(stroke.points) ? stroke.points : [];
  if (!points.length) return;
  context.save();
  context.beginPath();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = stroke.color || "#b34d3c";
  context.fillStyle = stroke.color || "#b34d3c";
  context.lineWidth = Math.max(1.5, Number(stroke.size || 0.004) * width);
  context.globalAlpha = stroke.tool === "highlighter" ? 0.34 : 0.96;
  const first = points[0];
  context.moveTo(first.x * width, first.y * height);
  for (let index = 1; index < points.length; index += 1) {
    context.lineTo(points[index].x * width, points[index].y * height);
  }
  if (points.length === 1) {
    context.arc(first.x * width, first.y * height, context.lineWidth / 2, 0, Math.PI * 2);
    context.fill();
  } else {
    context.stroke();
  }
  context.restore();
}

function setTool(tool) {
  state.tool = tool;
  $("studio-pen").classList.toggle("is-active", tool === "pen");
  $("studio-highlighter").classList.toggle("is-active", tool === "highlighter");
  $("studio-pen").setAttribute("aria-pressed",String(tool==="pen"));
  $("studio-highlighter").setAttribute("aria-pressed",String(tool==="highlighter"));
  $("studio-annotation-canvas").dataset.tool = tool;
}

function setColor(color) {
  state.color = color;
  document.querySelectorAll("[data-studio-color]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.studioColor === color);
    button.setAttribute("aria-pressed",String(button.dataset.studioColor===color));
  });
}

function annotationPoint(event) {
  const rect = $("studio-annotation-canvas").getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
  };
}

function beginStroke(event) {
  if (!state.pdf || !state.activePdfMaterial || state.pdfOpening || state.activeStroke) return;
  event.preventDefault();
  const canvas = $("studio-annotation-canvas");
  canvas.setPointerCapture?.(event.pointerId);
  state.activeStroke = {
    id: makeId(),
    lesson_id: state.lessonId,
    material_id: state.activePdfMaterial.id,
    page_number: state.pageNumber,
    user_id: state.userId,
    tool: state.tool,
    color: state.color,
    size: state.tool === "highlighter" ? 0.016 : 0.0035,
    points: [annotationPoint(event)]
  };
  redrawAnnotations();
}

function moveStroke(event) {
  if (!state.activeStroke) return;
  const point = annotationPoint(event);
  const last = state.activeStroke.points.at(-1);
  if (Math.hypot(point.x - last.x, point.y - last.y) < 0.0012) return;
  if (state.activeStroke.points.length >= 1800) return;
  state.activeStroke.points.push(point);
  redrawAnnotations();
  const now = Date.now();
  if (now - state.lastStrokeBroadcastAt >= 45) {
    state.lastStrokeBroadcastAt = now;
    broadcast("pdf-stroke-preview", {
      materialId: state.activeStroke.material_id,
      pageNumber: state.activeStroke.page_number,
      stroke: state.activeStroke,
      userId: state.userId
    });
  }
}

async function finishStroke() {
  if (!state.activeStroke) return;
  const stroke = state.activeStroke;
  state.activeStroke = null;
  redrawAnnotations();

  try {
    const { error } = await supabase.from("lesson_workspace_strokes").insert(stroke);
    if (error) throw error;
    if (state.destroyed) return;
    if (state.activePdfMaterial?.id === stroke.material_id && state.pageNumber === stroke.page_number) state.strokes.push(stroke);
    state.remoteActiveStrokes.delete(stroke.id);
    redrawAnnotations();
    await broadcast("pdf-stroke", {
      materialId: stroke.material_id,
      pageNumber: stroke.page_number,
      stroke,
      userId: state.userId
    });
  } catch (error) {
    state.remoteActiveStrokes.delete(stroke.id);
    console.error("Could not save lesson annotation", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    setStatus("Kunne ikke lagre markeringen. Kontroller tilkoblingen.", "error");
  }
}

async function clearCurrentPage() {
  if (!state.activePdfMaterial || state.pdfOpening || state.role !== "teacher") return;
  const materialId=state.activePdfMaterial.id;
  const pageNumber=state.pageNumber;
  const { error } = await supabase.from("lesson_workspace_strokes")
    .delete()
    .eq("lesson_id",state.lessonId)
    .eq("material_id",materialId)
    .eq("page_number",pageNumber);
  if(error){setStatus("Kunne ikke rydde siden.","error");return;}
  if(state.destroyed)return;
  if(state.activePdfMaterial?.id===materialId&&state.pageNumber===pageNumber){
    state.strokes=[];state.remoteActiveStrokes.clear();redrawAnnotations();
  }
  await broadcast("pdf-clear-page",{materialId,pageNumber,userId:state.userId});
  setStatus("Markeringene på siden er fjernet.","success");
}

async function ensureAudio() {
  if(state.audioLoadPromise)return state.audioLoadPromise;
  state.audioLoadPromise=initializePianoAudio().finally(()=>{state.audioLoadPromise=null;});
  return state.audioLoadPromise;
}

async function initializePianoAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    setStatus("Denne nettleseren støtter ikke Web Audio.", "warning");
    return false;
  }

  try {
    if (!state.audioContext) {
      state.audioContext = new AudioContextClass();
      state.ownsAudioContext = true;
    }
    if (state.audioContext.state === "suspended") await state.audioContext.resume();

    if (!state.pianoInstrument || !state.remotePianoInstrument) {
      if (!pianoLibraryPromise) {
        pianoLibraryPromise = import("https://esm.sh/smplr@1.3.0");
      }
      const { SplendidGrandPiano, CacheStorage, SampleLoader } = await pianoLibraryPromise;
      const notes = Array.from({ length: 88 }, (_, index) => 21 + index);
      const sampleStorage = typeof caches !== "undefined" ? CacheStorage() : undefined;
      // Share decoded sample buffers, while keeping the local and remote instruments
      // on independent Web Audio destinations so their levels never affect each other.
      state.pianoSampleLoader ||= SampleLoader(state.audioContext);
      const sharedOptions = {
        loader: state.pianoSampleLoader,
        volume: 88,
        velocity: 92,
        decayTime: 0.55,
        ...(sampleStorage ? { storage: sampleStorage } : {}),
        notesToLoad: {
          notes,
          velocityRange: [1, 127],
          fallback: "nearest"
        },
        onLoadProgress: ({ loaded, total }) => {
          setStatus(`LASTER PIANOLYD … ${loaded}/${total}`, "info");
        }
      };
      if (!state.pianoInstrument) {
        state.pianoInstrument = SplendidGrandPiano(state.audioContext, {
          ...sharedOptions,
          destination: state.pianoDestination || state.audioContext.destination
        });
      }
      if (!state.remotePianoInstrument) {
        state.remotePianoInstrument = SplendidGrandPiano(state.audioContext, {
          ...sharedOptions,
          destination: state.remotePianoDestination || state.audioContext.destination
        });
      }
      await Promise.all([state.pianoInstrument.ready, state.remotePianoInstrument.ready]);
    }

    if (state.destroyed) {
      state.pianoInstrument?.dispose?.();
      state.remotePianoInstrument?.dispose?.();
      return false;
    }
    state.audioEnabled = true;
    $("studio-piano-audio").textContent = "PIANOLYD ER AKTIV";
    $("studio-piano-audio").classList.add("is-active");
    setStatus("PIANOLYD ER KLAR", "success");
    return true;
  } catch (error) {
    console.error("Sampled piano could not be loaded", {
      message: error?.message || "Unknown error"
    });
    state.audioEnabled = false;
    setStatus("Kunne ikke laste pianolyden. Kontroller internettforbindelsen og prøv igjen.", "error");
    return false;
  }
}

function syncPressedKey(midi) {
  const suffix = `:${Number(midi)}`;
  const noteIsActive = state.locallyHeldNotes.has(Number(midi)) || [...state.activeNotes.keys()].some((key) => key.endsWith(suffix)) ||
    [...state.remoteVisualNotes].some((key) => key.endsWith(suffix));
  document.querySelectorAll(`[data-midi="${Number(midi)}"]`).forEach((key) => {
    key.classList.toggle("is-pressed", noteIsActive);
  });
}

function setRemoteNoteVisual(midi, sourceUserId, pressed) {
  const note = Number(midi);
  const key = `${sourceUserId}:${note}`;
  if (pressed) state.remoteVisualNotes.add(key);
  else state.remoteVisualNotes.delete(key);
  syncPressedKey(note);
}

function pianoInstrumentForSource(sourceUserId) {
  return sourceUserId === state.userId
    ? state.pianoInstrument
    : (state.remotePianoInstrument || state.pianoInstrument);
}

function playTone(midi, sourceUserId = state.userId, velocity = 92) {
  if (!state.audioEnabled || !Number.isInteger(Number(midi))) return;
  const instrument = pianoInstrumentForSource(sourceUserId);
  if (!instrument) return;
  const note = Number(midi);
  const pitch = midiNoteName(note);
  if (!pitch) return;
  const stopId = `${sourceUserId}:${note}`;
  try {
    if (state.activeNotes.has(stopId)) return;
    instrument.start({ note: pitch, stopId, velocity: Math.max(1, Math.min(127, Number(velocity) || 92)) });
    state.activeNotes.set(stopId, true);
    syncPressedKey(note);
  } catch (error) {
    console.warn("Could not play piano note", { note, message: error?.message || "Unknown error" });
  }
}

function playRemoteNote(midi, sourceUserId, velocity = 92) {
  if (!state.audioEnabled || !state.pianoInstrument || !sourceUserId) return;
  playTone(Number(midi), sourceUserId, velocity);
}

function releaseNote(midi, sourceUserId = state.userId) {
  const note = Number(midi);
  const stopId = `${sourceUserId}:${note}`;
  const instrument = pianoInstrumentForSource(sourceUserId);
  if (instrument && state.activeNotes.has(stopId)) {
    try { instrument.stop(stopId); } catch { /* The note may already have ended. */ }
    state.activeNotes.delete(stopId);
  }
  syncPressedKey(note);
}

async function pianoNoteOn(midi, announce = true, source = "pointer", velocity = 92) {
  const note=Number(midi);
  if(!isValidPianoNote(note)||state.destroyed)return;
  const sources=state.localNoteSources.get(note)||new Set();
  if(sources.has(source))return;
  const alreadyHeld=sources.size>0;
  sources.add(source);state.localNoteSources.set(note,sources);
  state.locallyHeldNotes.add(note);syncPressedKey(note);
  if(alreadyHeld)return;
  // Publish the MIDI event before awaiting local sample readiness. The receiver
  // has its own instrument instance; its attack must not wait for this device.
  if(announce)void broadcastPiano("piano-note-on",{midi:note,userId:state.userId,velocity,...(source.startsWith("midi:")?{input:"midi"}:{})});
  const ready=state.audioEnabled&&state.audioContext?.state==="running" || await ensureAudio();
  if(!ready||state.localNoteSources.get(note)!==sources||!state.locallyHeldNotes.has(note)||state.destroyed)return;
  playTone(note,state.userId,velocity);
}

function pianoNoteOff(midi, announce = true, source = "pointer") {
  const note=Number(midi);
  if(!isValidPianoNote(note))return;
  const sources=state.localNoteSources.get(note);
  if(!sources?.delete(source))return;
  if(sources.size)return;
  state.localNoteSources.delete(note);
  const wasHeld=state.locallyHeldNotes.delete(note);
  releaseNote(note,state.userId);
  if(announce&&wasHeld)void broadcastPiano("piano-note-off",{midi:note,userId:state.userId});
}

function buildPiano() {
  const viewport = $("studio-piano-keyboard");
  const keyboard = $("studio-piano-keys");
  if (!viewport || !keyboard) return;

  keyboard.replaceChildren();
  const whiteSemitones = new Set([0, 2, 4, 5, 7, 9, 11]);
  const whiteNotes = [];
  const blackNotes = [];
  let whiteIndex = 0;

  for (let midi = 21; midi <= 108; midi += 1) {
    const semitone = midi % 12;
    const isWhite = whiteSemitones.has(semitone);
    const pitch = midiNoteName(midi);
    const button = document.createElement("button");
    button.type = "button";
    button.className = isWhite
      ? "studio-piano-key studio-piano-key-white"
      : "studio-piano-key studio-piano-key-black";
    button.dataset.midi = String(midi);
    button.setAttribute("aria-label", pitch);
    button.title = pitch;

    if (isWhite) {
      button.style.flex = "0 0 var(--piano-white-key-width)";
      if (semitone === 0) {
        const label = document.createElement("span");
        label.textContent = pitch;
        button.append(label);
      }
      whiteNotes.push({ midi, button });
      whiteIndex += 1;
    } else {
      const blackWidth = "var(--piano-black-key-width)";
      button.style.left = `calc(${whiteIndex} * var(--piano-white-key-width) - var(--piano-black-key-width) / 2)`;
      button.style.width = blackWidth;
      blackNotes.push(button);
    }



    if (isWhite) keyboard.append(button);
  }

  for (const button of blackNotes) keyboard.append(button);

  const finishPianoPointer = (event) => {
    const active = state.pianoPointer;
    if (!active || active.id !== event.pointerId) return;
    if (active.midi !== null) pianoNoteOff(active.midi);
    state.pianoPointer = null;
    if (active.type === "mouse" && viewport.hasPointerCapture?.(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
  };
  const beginPianoPointer = (event) => {
    const key = event.target.closest?.(".studio-piano-key");
    if (!key || !viewport.contains(key) || state.pianoPointer) return;
    const midi = Number(key.dataset.midi);
    if (!isValidPianoNote(midi)) return;
    if (event.pointerType === "mouse") {
      viewport.focus({preventScroll:true});
      event.preventDefault();
      viewport.setPointerCapture?.(event.pointerId);
    }
    state.pianoPointer = { id: event.pointerId, midi, type: event.pointerType || "mouse" };
    pianoNoteOn(midi);
  };
  const movePianoPointer = (event) => {
    const active = state.pianoPointer;
    if (!active || active.id !== event.pointerId || active.type !== "mouse") return;
    const key = document.elementFromPoint(event.clientX, event.clientY)?.closest?.(".studio-piano-key");
    if (!key || !viewport.contains(key)) {
      if (active.midi !== null) pianoNoteOff(active.midi);
      active.midi = null;
      return;
    }
    const midi = Number(key.dataset.midi);
    if (!isValidPianoNote(midi) || midi === active.midi) return;
    if (active.midi !== null) pianoNoteOff(active.midi);
    active.midi = midi;
    pianoNoteOn(midi);
  };
  listen(keyboard,"pointerdown", beginPianoPointer);
  listen(viewport,"pointermove", movePianoPointer);
  listen(window,"pointerup", finishPianoPointer);
  listen(window,"pointercancel", finishPianoPointer);

  keyboard.style.setProperty("--piano-white-count", String(whiteNotes.length));

  const layoutBlackKeys = () => {
    // Read the actual rendered key widths. CSS custom properties may contain
    // clamp()/vw expressions, so parseFloat() on the variable itself can
    // silently fall back to a guessed width and shift black keys across octaves.
    const whiteWidth = whiteNotes[0]?.button.getBoundingClientRect().width || 0;
    const blackWidth = blackNotes[0]?.getBoundingClientRect().width || 0;
    if (!whiteWidth || !blackWidth) return;
    for (const button of blackNotes) {
      const index = Number(button.dataset.whiteBoundary || 0);
      button.style.left = `${index * whiteWidth - blackWidth / 2}px`;
      button.style.width = `${blackWidth}px`;
    }
  };
  blackNotes.forEach((button) => {
    const midi = Number(button.dataset.midi);
    const precedingWhiteCount = whiteNotes.filter((item) => item.midi < midi).length;
    button.dataset.whiteBoundary = String(precedingWhiteCount);
  });
  layoutBlackKeys();

  const getWhiteWidth = () => {
    const firstWhite = whiteNotes[0]?.button;
    return firstWhite?.getBoundingClientRect().width || 1;
  };
  const getNoteLabel = (midi) => midiNoteName(midi) || "—";
  const updateRangeControls = () => {
    const width = getWhiteWidth();
    const firstIndex = Math.max(0, Math.min(whiteNotes.length - 1, Math.floor((viewport.scrollLeft + 0.5) / width)));
    const visibleCount = Math.max(1, Math.ceil(viewport.clientWidth / width));
    const lastIndex = Math.min(whiteNotes.length - 1, firstIndex + visibleCount - 1);
    const label = $("studio-piano-range-label");
    const previous = $("studio-piano-prev-octave");
    const next = $("studio-piano-next-octave");
    if (label) label.textContent = `${getNoteLabel(whiteNotes[firstIndex].midi)} – ${getNoteLabel(whiteNotes[lastIndex].midi)}`;
    if (octaveSelect) {
      const firstMidi = whiteNotes[firstIndex].midi;
      octaveSelect.value = String(Math.max(1, Math.min(7, Math.floor(firstMidi / 12) - 1)));
    }
    if (previous) previous.disabled = viewport.scrollLeft <= 2;
    if (next) next.disabled = viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 2;
  };

  const octaveSelect = $("studio-piano-octave");
  const scrollToOctave = (octave, behavior = "smooth") => {
    const targetMidi = Number(octave) * 12 + 12;
    const targetIndex = whiteNotes.findIndex((item) => item.midi === targetMidi);
    if (targetIndex < 0) return;
    viewport.scrollTo({ left: targetIndex * getWhiteWidth(), behavior });
  };
  const scrollOctave = (direction) => {
    const width = getWhiteWidth();
    const firstIndex = Math.max(0, Math.round(viewport.scrollLeft / width));
    const currentMidi = whiteNotes[firstIndex]?.midi || 60;
    const currentOctave = Math.floor(currentMidi / 12) - 1;
    scrollToOctave(Math.max(1, Math.min(7, currentOctave + direction)));
  };
  listen($("studio-piano-prev-octave"),"click", () => scrollOctave(-1));
  listen($("studio-piano-next-octave"),"click", () => scrollOctave(1));
  listen(octaveSelect,"change", () => scrollToOctave(octaveSelect.value));

  listen(viewport,"scroll", () => {
    if (state.pianoScrollFrame) return;
    state.pianoScrollFrame = requestAnimationFrame(() => {
      state.pianoScrollFrame = 0;
      updateRangeControls();
    });
  }, { passive: true });

  let initialRangeSet=false;
  const resizePiano=()=>{
    if(state.destroyed||!viewport.clientWidth)return;
    layoutBlackKeys();
    if(!initialRangeSet){initialRangeSet=true;scrollToOctave(4,"auto");}
    updateRangeControls();
  };
  state.pianoScrollFrame=requestAnimationFrame(()=>{state.pianoScrollFrame=0;resizePiano();});
  const pianoResizeObserver=new ResizeObserver(resizePiano);
  pianoResizeObserver.observe(viewport);
  state.pianoResizeObserver = pianoResizeObserver;
}


function revealMidiKey(midi){
  const viewport=$("studio-piano-keyboard"),panel=$("studio-piano-panel");
  if(!viewport||panel?.hidden||panel?.inert||!viewport.clientWidth)return;
  const key=viewport.querySelector('[data-midi="'+Number(midi)+'"]');
  if(!key)return;
  const rect=key.getBoundingClientRect(),view=viewport.getBoundingClientRect();
  if(rect.left<view.left||rect.right>view.right){
    viewport.scrollLeft+=rect.left-view.left-Math.max(0,(viewport.clientWidth-rect.width)/2);
  }
}
function attachMidiInput(){
  const button=$("studio-midi-connect"),select=$("studio-midi-device"),status=$("studio-midi-status"),lastNote=$("studio-midi-last-note"),panel=$("studio-piano-panel");
  if(!button||!select||!status||!panel)return;
  const labels={
    idle:"MIDI er ikke tilkoblet.",
    unsupported:"Bruk Chrome eller Edge på en datamaskin for MIDI.",
    requesting:"Venter på MIDI-tillatelse …",
    denied:"MIDI-tilgang ble ikke gitt. Kontroller nettlesertillatelsene.",
    empty:"Ingen MIDI-enheter funnet. Koble til instrumentet.",
    choose:"Velg MIDI-enhet.",
    connected:"MIDI tilkoblet · Melody Voice Piano"
  };
  const controller=createMidiInput({
    enabled:()=>!state.destroyed&&!panel.hidden&&!panel.inert&&!document.hidden,
    onNote:(note,velocity,source)=>{
      revealMidiKey(note);
      const detail=describeMidiNote(note);
      if(lastNote&&detail){
        lastNote.textContent=`${detail.note} · MIDI ${detail.midi} · ${detail.frequencyHz} Hz`;
        lastNote.dataset.midi=String(detail.midi);
        lastNote.dataset.note=detail.note;
      }
      pianoNoteOn(note,true,source,velocity);
    },
    onRelease:(note,source)=>pianoNoteOff(note,true,source),
    onChange:info=>{
      status.textContent=labels[info.status]||labels.idle;
      const active=["connected","empty","choose"].includes(info.status);
      button.textContent=active?"Koble fra MIDI":"Koble til MIDI";
      button.dataset.connected=String(active);
      button.disabled=info.pending||!info.supported;
      select.replaceChildren(new Option("Velg MIDI-enhet",""));
      for(const port of info.devices)select.add(new Option(port.name,port.id));
      select.value=info.selectedId;
      select.hidden=!active||!info.devices.length;
      select.disabled=!active;
    }
  });
  state.midiInput=controller;
  if(!controller.supported){button.disabled=true;status.textContent=labels.unsupported;}
  listen(button,"click",()=>{
    if(button.dataset.connected==="true"){controller.disconnect();return;}
    const permission=controller.connect();
    ensureAudio().catch(()=>{});
    permission.catch(()=>{});
  });
  listen(select,"change",()=>controller.select(select.value));
  const observer=new MutationObserver(()=>{if(panel.hidden||panel.inert)controller.releaseAll();});
  observer.observe(panel,{attributes:true,attributeFilter:["hidden","inert"]});
  state.midiObserver=observer;
  listen(document,"visibilitychange",()=>{if(document.hidden)controller.releaseAll();});
}

function attachKeyboardShortcuts() {
  const panel=$("studio-piano-panel"),viewport=$("studio-piano-keyboard");
  viewport.tabIndex=0;
  const keyboard=bindPianoKeyboard({
    enabled:()=>!state.destroyed&&!panel.hidden&&!panel.inert,
    octave:()=>Number($("studio-piano-octave").value),
    onDown:midi=>{pianoNoteOn(midi,true,"keyboard");},
    onUp:midi=>{pianoNoteOff(midi,true,"keyboard");}
  });
  const observer=new MutationObserver(()=>{if(panel.hidden||panel.inert)keyboard.release();});
  observer.observe(panel,{attributes:true,attributeFilter:["hidden","inert"]});
  listen(window,"blur",()=>{
    if(state.pianoPointer?.midi!=null)pianoNoteOff(state.pianoPointer.midi);
    state.pianoPointer=null;
  });
  listen($("studio-piano-audio"),"click",()=>viewport.focus({preventScroll:true}));
  listen($("studio-piano-octave"),"change",()=>viewport.focus({preventScroll:true}));
  listen($("studio-piano-prev-octave"),"click",()=>viewport.focus({preventScroll:true}));
  listen($("studio-piano-next-octave"),"click",()=>viewport.focus({preventScroll:true}));
  return ()=>{observer.disconnect();keyboard.destroy();};
}

async function applyResourceLink(value, { announce = true, sourceUserId = null, materialId = null } = {}) {
  let resource;
  try {
    resource = resolveLessonVideoEmbed(value);
  } catch (error) {
    $("studio-link-status").textContent = error.message;
    setStatus(error.message, "warning");
    return false;
  }

  const { url, embedUrl, type, videoId } = resource;
  clearStoredMaterialPreview();
  if (materialId) state.activeMaterial=state.materials.find(item=>item.id===materialId)||null;
  else if(announce)state.activeMaterial=null;
  renderRoomMaterialLibrary();
  clearYouTubePlayer();
  state.currentResourceUrl = url;
  state.currentResourceType = type;
  state.youtubePlaybackOwner = sourceUserId || state.userId;
  $("studio-link-url").value = url;
  $("studio-link-new-tab").disabled = false;
  $("studio-link-frame-wrap").hidden = false;
  $("studio-link-empty").hidden = true;

  const frame = $("studio-resource-frame");
  frame.onload = null;
  frame.onerror = () => {
    $("studio-link-status").textContent = "Nettstedet kan ikke vises her. Bruk «Åpne i ny fane».";
  };

  if (type === "youtube") {
    frame.title = "YouTube-video i undervisningsrommet";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.removeAttribute("sandbox");
    frame.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
    frame.allowFullscreen = true;

    const playerUrl = new URL(embedUrl);
    playerUrl.searchParams.set("enablejsapi", "1");
    playerUrl.searchParams.set("origin", window.location.origin);
    frame.loading = "eager";
    frame.src = playerUrl.href;
    $("studio-link-status").textContent = "Laster YouTube-video og klargjør synkronisering …";

    if (announce) {
      await broadcast("resource-link", { url, userId: state.userId, role: state.role, materialId });
    }

    try {
      await initializeYouTubePlayer(frame, videoId);
    } catch (error) {
      console.error("YouTube player initialization failed", {
        message: error?.message || "Unknown error"
      });
      $("studio-link-status").textContent = "Kunne ikke klargjøre YouTube-spilleren. Bruk «Åpne i ny fane».";
      return false;
    }
    return true;
  }

  frame.title = "Ekstern undervisningsressurs";
  frame.referrerPolicy = "no-referrer";
  frame.setAttribute("sandbox", "allow-scripts allow-forms allow-presentation");
  frame.removeAttribute("allow");
  frame.allowFullscreen = false;
  frame.loading = "eager";
  frame.onload = () => {
    $("studio-link-status").textContent = "Ressursen er lastet. Noen nettsteder kan begrense visning her.";
  };
  $("studio-link-status").textContent = "Åpner ressursen …";
  frame.src = embedUrl;

  if (announce) {
    await broadcast("resource-link", { url, userId: state.userId, role: state.role });
  }
  return true;
}

function attachEvents() {
  bindScoreLibrary(document,async id=>{
    const material=state.materials.find(item=>item.id===id&&isPdfMaterial(item));
    if(!material)return;
    if(!state.pdfOpening&&state.activePdfMaterial?.id===id)return;
    try{await openMaterial(material);}
    catch(error){
      console.error("Could not open lesson PDF",{message:error?.message||"Unknown error"});
      setStatus("Kunne ikke åpne PDF-filen. Kontroller at du har tilgang.","error");
    }
  },listen);
  listen($("studio-prev-page"),"click", () => {
    if (state.pageNumber > 1) renderPage(state.pageNumber - 1, { announce: true }).catch(() => {});
  });
  listen($("studio-next-page"),"click", () => {
    if (state.pdf && state.pageNumber < state.pdf.numPages) {
      renderPage(state.pageNumber + 1, { announce: true }).catch(() => {});
    }
  });
  listen($("studio-pen"),"click", () => setTool("pen"));
  listen($("studio-highlighter"),"click", () => setTool("highlighter"));
  document.querySelectorAll("[data-studio-color]").forEach((button) =>
    listen(button,"click", () => setColor(button.dataset.studioColor))
  );
  listen($("studio-clear-page"),"click", clearCurrentPage);

  const canvas = $("studio-annotation-canvas");
  listen(canvas,"pointerdown", beginStroke);
  listen(canvas,"pointermove", moveStroke);
  listen(canvas,"pointerup", finishStroke);
  listen(canvas,"pointercancel", finishStroke);
  listen(canvas,"lostpointercapture", finishStroke);

  listen($("studio-piano-audio"),"click", () => { ensureAudio(); });

  listen($("studio-material-library-list"),"click", async (event) => {
      const button = event.target.closest("[data-room-material-open]");
    if (!button) return;
    const material = state.materials.find((item) => item.id === button.dataset.roomMaterialOpen);
    if (!material) return;
    try {
      await openRoomMaterial(material);
    } catch (error) {
      console.error("Could not open lesson library item", { message: error?.message || "Unknown error" });
      setStatus("Kunne ikke åpne ressursen. Kontroller at du har tilgang.", "error");
    }
  });
  const uploadButton = $("studio-upload-pdf-button");
  const uploadInput = $("studio-upload-pdf");
  const uploadStatus = $("studio-upload-pdf-status");
  listen(uploadButton,"click", () => uploadInput?.click());
  listen(uploadInput,"change", async () => {
    const file = uploadInput.files?.[0];
    if (!file) return;
    uploadButton.disabled = true;
    uploadStatus.textContent = "Laster opp og deler notene …";
    uploadStatus.dataset.state = "loading";
    try { await uploadPdfToStudentLibrary(file); uploadStatus.textContent = "Notene er lagret i elevens materialbibliotek og åpnet for begge."; uploadStatus.dataset.state = "success"; }
    catch (error) { uploadStatus.textContent = explainMaterialError(error); uploadStatus.dataset.state = "error"; setStatus("Kunne ikke legge til noter i elevens bibliotek.", "error"); }
    finally { uploadButton.disabled = false; uploadInput.value = ""; }
  });

  listen($("studio-link-form"),"submit", async (event) => {
    event.preventDefault();
    await applyResourceLink($("studio-link-url").value, { announce: true });
  });
  listen($("studio-link-new-tab"),"click", () => {
    try {
      const { url } = resolveLessonVideoEmbed(state.currentResourceUrl);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      $("studio-link-status").textContent = error.message;
    }
  });
}

function watchViewerResize() {
  const host = $("studio-pdf-viewport");
  if (!window.ResizeObserver || !host) return;
  state.resizeObserver = new ResizeObserver(() => {
    if (!state.pdf || state.destroyed || state.pdfOpening || !host.clientWidth) return;
    window.clearTimeout(state.resizeTimer);
    state.resizeTimer = window.setTimeout(() => {
      if(!state.pdfOpening && host.clientWidth)renderPage(state.pageNumber).catch(() => {});
    }, 180);
  });
  state.resizeObserver.observe(host);
}

export async function initializeLessonStudioTools({ lessonId, roomData, initialLayout = "video", audioContext = null, pianoDestination = null, remotePianoDestination = null, audioMode = "mixed" }) {
  state.lessonId = lessonId;
  state.roomData = roomData;
  state.role = roomData?.role;
  state.currentLayout = WORKSPACE_LAYOUT_IDS.has(initialLayout) ? initialLayout : "video";
  // A fresh teacher entry starts a new conversation layout; a student joining later follows current presence.
  state.layoutUpdatedAt = state.role === "teacher" ? Date.now() : 0;
  state.currentMode = null;
  state.modeUpdatedAt = 0;
  const uploadPdfButton = $("studio-upload-pdf-button");
  if (uploadPdfButton) uploadPdfButton.hidden = state.role !== "teacher";
  state.audioContext = audioContext;
  state.pianoDestination = pianoDestination;
  state.remotePianoDestination = remotePianoDestination;
  state.audioMode = audioMode === "separate" ? "separate" : "mixed";
  state.remotePianoAudioViaMeeting = null;
  state.ownsAudioContext = !audioContext;
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  state.userId = sessionData?.session?.user?.id;
  if (!state.userId) throw new Error("Authentication is required for lesson tools.");
  // Resolve the expected peer from RLS-protected records, not broadcast claims.
  const {data:lesson,error:lessonError}=await supabase.from("lessons").select("teacher_user_id,student_profile_id,studio_id").eq("id",lessonId).single();
  if(lessonError||!lesson) throw lessonError||new Error("Lesson unavailable");
  // The JaaS room-token response intentionally omits the student's profile ID.
  // Resolve it from the RLS-protected lesson row before loading either participant's materials.
  state.roomData = {
    ...state.roomData,
    studio_id: lesson.studio_id,
    student_profile_id: lesson.student_profile_id
  };
  state.remoteRole=state.role==="teacher"?"student":"teacher";
  if(state.role==="student") state.remoteId=lesson.teacher_user_id;
  else {
    const {data:student,error:studentError}=await supabase.from("student_profiles").select("studio_member_id").eq("id",lesson.student_profile_id).eq("studio_id",lesson.studio_id).single();
    if(studentError||!student)throw studentError||new Error("Student unavailable");
    const {data:member,error:memberError}=await supabase.from("studio_members").select("user_id").eq("id",student.studio_member_id).eq("studio_id",lesson.studio_id).eq("role","student").eq("status","active").single();
    if(memberError||!member)throw memberError||new Error("Student membership unavailable");
    state.remoteId=member.user_id;
  }
  state.listeners=createWorkspaceListeners();
  layoutSync = createWorkspaceLayoutSync({
    state,
    send: (event,payload) => broadcast(event,payload,{quiet:true}),
    onRemote: (layout,layoutUpdatedAt) => window.dispatchEvent(new CustomEvent("lesson-workspace-layout",{detail:{layout,layoutUpdatedAt}}))
  });

  try {
    await loadAvailableMaterials();
  } catch (error) {
    console.error("Lesson PDF library could not be loaded", { message: error?.message || "Unknown error" });
    setStatus("Kunne ikke hente delte PDF-filer.", "warning");
  }

  buildPiano();
  attachEvents();
  state.removeKeyboardShortcuts = attachKeyboardShortcuts();
  attachMidiInput();
  watchViewerResize();
  setTool("pen");
  setColor(state.color);
  setPageLabel();

  const connected = await connectWorkspaceChannel();
  if (!connected) {
    setStatus("Piano og PDF fungerer, men sanntid mellom deltakerne er ikke tilkoblet.", "warning");
  }
  return {
    isRealtimeConnected() {
      return state.connected && state.channelStatus === "SUBSCRIBED" && !state.destroyed;
    },
    broadcastMode(mode) {
      return layoutSync?.select(WORKSPACE_MODE_LAYOUTS[mode]);
    },
    syncModePresence(mode, modeUpdatedAt = 0) {
      const layout = WORKSPACE_MODE_LAYOUTS[mode];
      if (!layout) return false;
      return modeUpdatedAt ? layoutSync?.receive(layout, Number(modeUpdatedAt)) : layoutSync?.select(layout);
    },
    broadcastLayout(layout) {
      return layoutSync?.select(layout);
    },
    destroy() {
      if (state.destroyed) return;
      state.midiObserver?.disconnect();
      state.midiInput?.destroy();
      window.clearInterval(state.midiLatencyTimer);
      state.midiLatencyTimer = 0;
      state.pendingMidiPings.clear();
      state.midiLatencySamples = [];
      state.destroyed = true;
      layoutSync?.destroy();
      state.listeners?.destroy();
      state.pianoResizeObserver?.disconnect();
      cancelAnimationFrame(state.pianoScrollFrame);
      for (const timer of state.pendingTimers) window.clearTimeout(timer);
      state.pendingTimers.clear();
      state.renderVersion++;
      state.pdfOpenSequence++;
      state.resourceGeneration++;
      state.renderTask?.cancel?.();
      state.resizeObserver?.disconnect();
      window.clearTimeout(state.resizeTimer);
      state.removeKeyboardShortcuts?.();
      for (const stopId of [...state.activeNotes.keys()]) {
        const separator = stopId.lastIndexOf(":");
        const userId = stopId.slice(0, separator);
        const midi = Number(stopId.slice(separator + 1));
        releaseNote(midi, userId);
      }
      state.locallyHeldNotes.clear();
      state.localNoteSources.clear();
      state.remoteVisualNotes.clear();
      state.remotePianoAudioViaMeeting = null;
      clearYouTubePlayer();
      clearStoredMaterialPreview();
      window.clearTimeout(state.materialRefreshTimer);
      state.pianoInstrument?.dispose?.();
      state.remotePianoInstrument?.dispose?.();
      if (state.ownsAudioContext) state.audioContext?.close?.().catch(() => {});
      state.audioContext = null;
      state.pianoDestination = null;
      state.remotePianoDestination = null;
      state.remotePianoInstrument = null;
      state.pianoSampleLoader = null;
      state.pdf?.destroy?.();
      if (state.channel) supabase.removeChannel(state.channel);
      state.channel = null;
      state.connected = false;
    }
  };
}
