// Playback sync for two independent YouTube iframe players.
// Repeated state snapshots compensate for network delay and independent buffering.
export const YOUTUBE_SYNC_INTERVAL_MS = 300;
export const YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS = 0.35;
export const YOUTUBE_SYNC_MAX_TRANSIT_MS = 2000;
export const YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT = 3;
export const YOUTUBE_CLOCK_SYNC_RETRY_INTERVAL_MS = 250;
export const YOUTUBE_CLOCK_SYNC_MAX_ATTEMPTS = 12;

const MIN_EPOCH_MS = 1_000_000_000_000;
const MAX_EPOCH_MS = 4_102_444_800_000;

export function getYouTubeClockSyncSample({
  clientSentAt,
  ownerReceivedAt,
  ownerSentAt,
  clientReceivedAt,
  clientElapsedMs
} = {}) {
  const values = [clientSentAt, ownerReceivedAt, ownerSentAt, clientReceivedAt, clientElapsedMs].map(Number);
  if (!values.every(Number.isFinite)) return null;
  const [t1, t2, t3, t4, elapsed] = values;
  if ([t1, t2, t3, t4].some(value => value < MIN_EPOCH_MS || value > MAX_EPOCH_MS) ||
      elapsed < 0 || elapsed > 10000 || t3 < t2) return null;

  // NTP-style estimate: owner clock minus student clock.
  const offsetMs = ((t2 - t1) + (t3 - t4)) / 2;
  // Use the student's monotonic clock for RTT so local wall-clock skew is irrelevant.
  const rttMs = elapsed - (t3 - t2);
  if (!Number.isFinite(offsetMs) || Math.abs(offsetMs) > 24 * 60 * 60 * 1000 ||
      !Number.isFinite(rttMs) || rttMs < 0 || rttMs > 5000) return null;

  return { offsetMs, rttMs };
}

export function selectYouTubeClockOffset(samples, maxSamples = YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT) {
  if (!Array.isArray(samples) || !Number.isInteger(maxSamples) || maxSamples < 1 || maxSamples > 9) return null;
  const valid = samples.filter(sample =>
    sample && Number.isFinite(sample.offsetMs) && Number.isFinite(sample.rttMs) &&
    sample.rttMs >= 0 && sample.rttMs <= 5000
  ).sort((a, b) => a.rttMs - b.rttMs).slice(0, maxSamples);
  if (!valid.length) return null;
  const offsets = valid.map(sample => sample.offsetMs).sort((a, b) => a - b);
  const middle = Math.floor(offsets.length / 2);
  const offsetMs = offsets.length % 2
    ? offsets[middle]
    : (offsets[middle - 1] + offsets[middle]) / 2;
  return {
    offsetMs,
    medianRttMs: valid.map(sample => sample.rttMs).sort((a, b) => a - b)[Math.floor(valid.length / 2)],
    sampleCount: valid.length
  };
}

export function getYouTubePlaybackSyncPlan(
  payload,
  {
    now = Date.now(),
    currentTime = 0,
    localState = -1,
    driftThresholdSeconds = YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS,
    clockOffsetMs = 0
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
  const hasClockOffset = clockOffsetMs !== null && clockOffsetMs !== undefined && Number.isFinite(Number(clockOffsetMs));
  // When clock sync is unavailable, do not guess the age from two different system clocks.
  const transitMs = remoteState === 1 && hasClockOffset
    ? Math.min(YOUTUBE_SYNC_MAX_TRANSIT_MS, Math.max(0, Number(now) + Number(clockOffsetMs) - sentAt))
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
