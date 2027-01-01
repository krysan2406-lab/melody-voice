// Audio capture and mix defaults for music lessons.
// Avoid speech-oriented processing that can gate or reshape sustained vocals
// when a student or teacher plays an instrument at the same time.
export const LESSON_AUDIO_MIX = Object.freeze({
  microphone: 1,
  piano: 0.62
});

export function createLessonMicrophoneConstraints(deviceId = "", audioMode = "mixed") {
  const selectedDevice = typeof deviceId === "string" ? deviceId.trim() : "";
  const professionalAudio = audioMode === "separate";
  return {
    audio: {
      ...(selectedDevice ? { deviceId: { exact: selectedDevice } } : {}),
      // In Professional Audio, piano notes and shared video are delivered on their
      // own paths. Do not feed local speaker playback back into the microphone.
      // Standard mode retains remote-only AEC for legacy local accompaniment.
      echoCancellation: professionalAudio ? "all" : "remote-only",
      noiseSuppression: false,
      autoGainControl: false
    },
    video: false
  };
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
