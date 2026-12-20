// Audio capture and mix defaults for music lessons.
// Avoid speech-oriented processing that can gate or reshape sustained vocals
// when a student or teacher plays an instrument at the same time.
export const LESSON_AUDIO_MIX = Object.freeze({
  microphone: 1,
  piano: 0.62
});

export function createLessonMicrophoneConstraints(deviceId = "") {
  const selectedDevice = typeof deviceId === "string" ? deviceId.trim() : "";
  return {
    audio: {
      ...(selectedDevice ? { deviceId: { exact: selectedDevice } } : {}),
      // Keep local accompaniment, but remove remote WebRTC playback from mic capture.
      echoCancellation: "remote-only",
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
