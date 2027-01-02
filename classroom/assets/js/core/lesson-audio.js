// Audio capture and mix defaults for music lessons.
// Avoid speech-oriented processing that can gate or reshape sustained vocals
// when a student or teacher plays an instrument at the same time.
export const LESSON_AUDIO_MIX = Object.freeze({
  microphone: 1,
  piano: 0.62
});

export function createLessonMicrophoneConstraints(deviceId = "", audioMode = "mixed", localMediaPlayback = false, supportedConstraints = {}, headphonesConnected = false) {
  const selectedDevice = typeof deviceId === "string" ? deviceId.trim() : "";
  const professionalAudio = audioMode === "separate";
  return {
    audio: {
      ...(selectedDevice ? { deviceId: { exact: selectedDevice } } : {}),
      // When local video/audio is playing, cancel the local system playout from
      // the mic. Each participant hears their own synchronized player instance.
      // Professional mode assumes headphones and prioritizes natural, low-latency capture.
      // Standard mode cancels local system playback while synchronized lesson media is active.
      echoCancellation: headphonesConnected === true
        ? "remote-only"
        : professionalAudio || localMediaPlayback ? "all" : "remote-only",
      // Ask for a short capture pipeline where the browser exposes this constraint.
      ...(supportedConstraints?.latency === true ? { latency: { ideal: 0.01 } } : {}),
      noiseSuppression: false,
      autoGainControl: false
    },
    video: false
  };
}

export function createLessonPlaybackEchoController({
  getTrack,
  getAudioMode,
  getAdditionalConstraints = () => ({}),
  getEchoCancellationMode = null,
  onError = () => {}
} = {}) {
  const activeSources = new Set();
  let appliedTrack = null;
  let appliedMode = null;
  let queue = Promise.resolve();

  async function applyMode(track, mode) {
    if (typeof track?.applyConstraints !== "function") {
      throw new Error("Microphone track does not support applyConstraints.");
    }
    let additional = {};
    try {
      const requested = getAdditionalConstraints?.(track);
      if (requested && typeof requested === "object" && !Array.isArray(requested)) additional = requested;
    } catch {
      // Optional capture hints must never prevent microphone echo processing.
    }
    // Preserve low-latency capture hints whenever echo cancellation is updated.
    const base = { ...additional, noiseSuppression: false, autoGainControl: false };
    try {
      await track.applyConstraints({ ...base, echoCancellation: mode });
    } catch (error) {
      if (mode !== "all") throw error;
      await track.applyConstraints({ ...base, echoCancellation: true });
    }

    const actual = track.getSettings?.().echoCancellation;
    if (mode === "all" && (actual === false || actual === "remote-only")) {
      await track.applyConstraints({ ...base, echoCancellation: true });
      const fallback = track.getSettings?.().echoCancellation;
      if (fallback === false || fallback === "remote-only") {
        throw new Error("Browser did not apply local-playback echo cancellation.");
      }
    }
  }

  function sync() {
    queue = queue.catch(() => {}).then(async () => {
      const track = typeof getTrack === "function" ? getTrack() : null;
      if (!track || track.readyState === "ended") return false;
      let preferredMode = null;
      try {
        preferredMode = getEchoCancellationMode?.();
      } catch {
        // Use the safe legacy policy if the optional output-mode callback fails.
      }
      const mode = preferredMode === "all" || preferredMode === "remote-only"
        ? preferredMode
        : getAudioMode?.() === "separate"
          ? "remote-only"
          : activeSources.size > 0 ? "all" : "remote-only";
      if (track !== appliedTrack) {
        appliedTrack = track;
        appliedMode = null;
      }
      if (appliedMode === mode) return true;
      try {
        await applyMode(track, mode);
        if (typeof getTrack === "function" && getTrack() !== track) return false;
        appliedMode = mode;
        return true;
      } catch (error) {
        onError(error, mode);
        return false;
      }
    });
    return queue;
  }

  function setSource(sourceId, active) {
    const key = String(sourceId || "").trim();
    if (!key) return Promise.resolve(false);
    if (active === true) activeSources.add(key);
    else activeSources.delete(key);
    return sync();
  }

  return {
    setSource,
    sync,
    clear() {
      activeSources.clear();
      return sync();
    },
    isPlaybackActive() {
      return activeSources.size > 0;
    }
  };
}

// Prefer a short incoming voice buffer; the browser may raise this automatically if network jitter requires it.
export const LESSON_AUDIO_CONTEXT_LATENCY_HINT_SECONDS = 0.01;

export function collectLessonAudioRuntimeDiagnostics({
  navigatorLike = null,
  audioContext = null,
  microphoneTrack = null,
  receiver = null
} = {}) {
  let supportedConstraints = {};
  try {
    supportedConstraints = navigatorLike?.mediaDevices?.getSupportedConstraints?.() || {};
  } catch {
    // Capability checks are diagnostic only; unsupported APIs must not break a lesson.
  }

  let microphoneSettings = {};
  try {
    microphoneSettings = microphoneTrack?.getSettings?.() || {};
  } catch {
    // Some browser/device combinations do not expose track settings.
  }

  const userAgent = String(navigatorLike?.userAgent || "");
  const brands = Array.isArray(navigatorLike?.userAgentData?.brands)
    ? navigatorLike.userAgentData.brands.map(item => String(item?.brand || ""))
    : [];
  const brandText = brands.join(" ");
  let browser = "Unknown";
  if (/Microsoft Edge/i.test(brandText) || /Edg(?:A|iOS)?\//.test(userAgent)) browser = "Edge";
  else if (/Firefox/i.test(brandText) || /Firefox\//.test(userAgent) || /FxiOS\//.test(userAgent)) browser = "Firefox";
  else if (/Google Chrome|Chromium/i.test(brandText) || /Chrome\//.test(userAgent) || /CriOS\//.test(userAgent)) browser = "Chrome";
  else if (/Safari\//.test(userAgent)) browser = "Safari";

  const iosEngine = /iPhone|iPad|iPod|EdgiOS\//.test(userAgent) ||
    /CriOS\//.test(userAgent) || /FxiOS\//.test(userAgent);
  const engine = iosEngine || browser === "Safari" ? "WebKit"
    : browser === "Firefox" ? "Gecko"
      : browser === "Edge" || browser === "Chrome" ? "Blink" : "unknown";

  const secondsToMs = value => Number.isFinite(Number(value))
    ? Math.round(Number(value) * 1000 * 10) / 10
    : null;
  const finiteNumber = value => Number.isFinite(Number(value)) ? Number(value) : null;
  const hasReceiverProperty = property => {
    try {
      return Boolean(receiver && property in Object(receiver));
    } catch {
      return false;
    }
  };

  return {
    browser: `${browser} / ${engine}`,
    microphone: {
      latencyConstraintSupported: supportedConstraints.latency === true,
      latencyMs: secondsToMs(microphoneSettings.latency),
      sampleRate: finiteNumber(microphoneSettings.sampleRate),
      channelCount: finiteNumber(microphoneSettings.channelCount),
      echoCancellation: microphoneSettings.echoCancellation ?? null,
      noiseSuppression: microphoneSettings.noiseSuppression ?? null,
      autoGainControl: microphoneSettings.autoGainControl ?? null
    },
    audioContext: {
      state: typeof audioContext?.state === "string" ? audioContext.state : null,
      sampleRate: finiteNumber(audioContext?.sampleRate),
      latencyHint: audioContext?.latencyHint ?? null,
      baseLatencyMs: secondsToMs(audioContext?.baseLatency),
      outputLatencyMs: secondsToMs(audioContext?.outputLatency)
    },
    receiver: {
      jitterBufferTargetSupported: hasReceiverProperty("jitterBufferTarget"),
      playoutDelayHintSupported: hasReceiverProperty("playoutDelayHint")
    }
  };
}

export const LESSON_AUDIO_JITTER_BUFFER_TARGET_MS = 30;
// A higher ceiling gives the mixed voice + sampled-piano track room for clearer Opus encoding.
export const LESSON_AUDIO_MAX_BITRATE_BPS = 96000;

export function applyLessonAudioJitterBufferTarget(receiver, targetMs = LESSON_AUDIO_JITTER_BUFFER_TARGET_MS) {
  const target = Number(targetMs);
  if (!receiver || !Number.isFinite(target) || target < 20 || target > 4000) return false;

  try {
    if ("jitterBufferTarget" in receiver) {
      receiver.jitterBufferTarget = target;
      return Number(receiver.jitterBufferTarget) === target;
    }
  } catch {
    // Try the legacy browser hint below.
  }

  try {
    if ("playoutDelayHint" in receiver) {
      receiver.playoutDelayHint = target / 1000;
      return Math.abs(Number(receiver.playoutDelayHint) - target / 1000) < 0.001;
    }
  } catch {
    // This browser does not expose a writable playout-delay control.
  }
  return false;
}

export async function applyLessonAudioSenderBitrateLimit(sender, maxBitrate = LESSON_AUDIO_MAX_BITRATE_BPS) {
  const bitrate = Number(maxBitrate);
  if (!sender || typeof sender.getParameters !== "function" || typeof sender.setParameters !== "function" ||
      !Number.isInteger(bitrate) || bitrate < 16000 || bitrate > 510000) return false;
  try {
    // setParameters must receive the exact object returned by getParameters().
    const parameters = sender.getParameters();
    if (!Array.isArray(parameters?.encodings) || parameters.encodings.length === 0) return false;
    let changed = false;
    for (const encoding of parameters.encodings) {
      const current = Number(encoding.maxBitrate);
      if (!Number.isFinite(current) || current < bitrate) {
        encoding.maxBitrate = bitrate;
        changed = true;
      }
    }
    if (changed) await sender.setParameters(parameters);
    return true;
  } catch {
    // Keep the existing Jitsi/browser bitrate policy if this sender rejects the hint.
    return false;
  }
}

export function setMusicContentHint(track) {
  if (!track || track.kind !== "audio") return false;
  try {
    track.contentHint = "music";
    return track.contentHint === "music";
  } catch {
    return false;
  }
}

export function clampRoomVolume(value, fallback = 1) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    const safeFallback = Number(fallback);
    return Number.isFinite(safeFallback) ? Math.min(1, Math.max(0, safeFallback)) : 1;
  }
  return Math.min(1, Math.max(0, numeric));
}

const ROOM_AUDIO_PREFERENCES_PREFIX = "melody-voice:lesson-audio:v1:";

export function readLessonAudioPreferences(storage, userId, defaults = {
  microphone: LESSON_AUDIO_MIX.microphone,
  piano: LESSON_AUDIO_MIX.piano,
  remote: 1,
  remotePiano: 1
}) {
  const safeDefaults = {
    microphone: clampRoomVolume(defaults.microphone, LESSON_AUDIO_MIX.microphone),
    piano: clampRoomVolume(defaults.piano, LESSON_AUDIO_MIX.piano),
    remote: clampRoomVolume(defaults.remote, 1),
    remotePiano: clampRoomVolume(defaults.remotePiano, 1)
  };
  if (!storage || typeof userId !== "string" || !userId.trim()) return safeDefaults;
  try {
    const raw = storage.getItem(ROOM_AUDIO_PREFERENCES_PREFIX + userId.trim());
    if (!raw) return safeDefaults;
    const saved = JSON.parse(raw);
    return {
      microphone: clampRoomVolume(saved?.microphone, safeDefaults.microphone),
      piano: clampRoomVolume(saved?.piano, safeDefaults.piano),
      remote: clampRoomVolume(saved?.remote, safeDefaults.remote),
      remotePiano: clampRoomVolume(saved?.remotePiano, safeDefaults.remotePiano)
    };
  } catch {
    return safeDefaults;
  }
}

export function writeLessonAudioPreferences(storage, userId, preferences) {
  if (!storage || typeof userId !== "string" || !userId.trim()) return false;
  try {
    storage.setItem(ROOM_AUDIO_PREFERENCES_PREFIX + userId.trim(), JSON.stringify({
      microphone: clampRoomVolume(preferences?.microphone, LESSON_AUDIO_MIX.microphone),
      piano: clampRoomVolume(preferences?.piano, LESSON_AUDIO_MIX.piano),
      remote: clampRoomVolume(preferences?.remote, 1),
      remotePiano: clampRoomVolume(preferences?.remotePiano, 1)
    }));
    return true;
  } catch {
    return false;
  }
}
