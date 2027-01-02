// Playback sync for two independent YouTube iframe players.
// Repeated state snapshots compensate for network delay and independent buffering.
export const YOUTUBE_SYNC_INTERVAL_MS = 300;
export const YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS = 0.35;
export const YOUTUBE_SYNC_MAX_TRANSIT_MS = 2000;

export function getYouTubePlaybackSyncPlan(
  payload,
  {
    now = Date.now(),
    currentTime = 0,
    localState = -1,
    driftThresholdSeconds = YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS
  } = {}
) {
  if (!payload || typeof payload !== "object") return null;

  const remoteState = Number(payload.playerState);
  const sentAt = Number(payload.sentAt);
  const remoteTime = Number(payload.currentTime);
  const localTime = Number(currentTime);
  const threshold = Number(driftThresholdSeconds);

  if (![0, 1, 2].includes(remoteState) ||
      !Number.isFinite(sentAt) || sentAt <= 0 ||
      !Number.isFinite(remoteTime) || remoteTime < 0 || remoteTime > 86400 ||
      !Number.isFinite(localTime) || localTime < 0 ||
      !Number.isFinite(threshold) || threshold < 0 || threshold > 5) {
    return null;
  }

  // Account for Realtime transit while playing. Do not advance a paused target.
  const transitMs = remoteState === 1
    ? Math.min(YOUTUBE_SYNC_MAX_TRANSIT_MS, Math.max(0, Number(now) - sentAt))
    : 0;
  const targetTime = Math.max(0, remoteTime + transitMs / 1000);
  const driftSeconds = targetTime - localTime;

  return {
    remoteState,
    sentAt,
    targetTime,
    driftSeconds,
    shouldSeek: Math.abs(driftSeconds) > threshold,
    shouldPlay: remoteState === 1 && localState !== 1,
    shouldPause: remoteState !== 1 && localState !== remoteState
  };
}
