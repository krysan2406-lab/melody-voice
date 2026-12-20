export function syncVideoTrackState(track, tiles) {
  if (!track || typeof track.getType !== "function" || track.getType() !== "video" ||
      typeof track.isMuted !== "function") return false;

  const participantId = track.isLocal?.() ? "local" : track.getParticipantId?.();
  if (participantId === null || participantId === undefined || participantId === "") return false;
  const tile = tiles?.get?.(String(participantId));
  if (!tile?.tile || !tile.video || !tile.cameraOff) return false;

  const muted = Boolean(track.isMuted());
  tile.tile.classList.toggle("is-camera-off", muted);
  tile.video.setAttribute("aria-hidden", String(muted));
  tile.cameraOff.hidden = !muted;
  return true;
}
