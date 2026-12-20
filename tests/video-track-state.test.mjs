import test from "node:test";
import assert from "node:assert/strict";
import { syncVideoTrackState } from "../classroom/assets/js/core/video-track-state.js";

function createTile() {
  const classes = new Set();
  return {
    classes,
    tile: { classList: { toggle(name, force) { if (force) classes.add(name); else classes.delete(name); } } },
    video: { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } },
    cameraOff: { hidden: true }
  };
}

test("remote camera mute replaces the stale frame with camera-off state and unmute restores video", () => {
  const tile = createTile();
  const tiles = new Map([["teacher-endpoint", tile]]);
  let muted = false;
  const track = {
    getType: () => "video",
    isLocal: () => false,
    getParticipantId: () => "teacher-endpoint",
    isMuted: () => muted
  };

  assert.equal(syncVideoTrackState(track, tiles), true);
  assert.equal(tile.cameraOff.hidden, true);
  assert.equal(tile.video.attributes["aria-hidden"], "false");

  muted = true;
  assert.equal(syncVideoTrackState(track, tiles), true);
  assert.equal(tile.classes.has("is-camera-off"), true);
  assert.equal(tile.cameraOff.hidden, false);
  assert.equal(tile.video.attributes["aria-hidden"], "true");

  muted = false;
  assert.equal(syncVideoTrackState(track, tiles), true);
  assert.equal(tile.classes.has("is-camera-off"), false);
  assert.equal(tile.cameraOff.hidden, true);
  assert.equal(tile.video.attributes["aria-hidden"], "false");
});

test("local camera track maps to the local tile and non-video or unknown tracks are ignored", () => {
  const tile = createTile();
  const tiles = new Map([["local", tile]]);
  const localTrack = { getType: () => "video", isLocal: () => true, isMuted: () => true };
  assert.equal(syncVideoTrackState(localTrack, tiles), true);
  assert.equal(tile.cameraOff.hidden, false);

  assert.equal(syncVideoTrackState({ ...localTrack, getType: () => "audio" }, tiles), false);
  assert.equal(syncVideoTrackState({ ...localTrack, isLocal: () => false, getParticipantId: () => "missing" }, tiles), false);
});
