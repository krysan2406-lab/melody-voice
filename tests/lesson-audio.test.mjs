import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LESSON_AUDIO_MIX,
  createLessonMicrophoneConstraints,
  setMusicContentHint
} from "../classroom/assets/js/core/lesson-audio.js";

test("lesson microphone capture uses music-friendly processing and preserves selected device", () => {
  const selected = createLessonMicrophoneConstraints("  microphone-123  ");
  assert.deepEqual(selected, {
    audio: {
      deviceId: { exact: "microphone-123" },
      echoCancellation: "remote-only",
      noiseSuppression: false,
      autoGainControl: false
    },
    video: false
  });

  const defaultDevice = createLessonMicrophoneConstraints("");
  assert.equal("deviceId" in defaultDevice.audio, false);
  assert.equal(defaultDevice.audio.echoCancellation, "remote-only");
  assert.equal(defaultDevice.audio.noiseSuppression, false);
  assert.equal(defaultDevice.audio.autoGainControl, false);
});

test("lesson audio mix keeps microphone at unity and lowers piano without attenuating the voice bus", () => {
  assert.equal(LESSON_AUDIO_MIX.microphone, 1);
  assert.ok(LESSON_AUDIO_MIX.piano > 0.5 && LESSON_AUDIO_MIX.piano < 0.88);
});

test("music content hint is applied only to audio tracks", () => {
  const audioTrack = { kind: "audio", contentHint: "" };
  const videoTrack = { kind: "video", contentHint: "" };
  assert.equal(setMusicContentHint(audioTrack), true);
  assert.equal(audioTrack.contentHint, "music");
  assert.equal(setMusicContentHint(videoTrack), false);
  assert.equal(videoTrack.contentHint, "");
  assert.equal(setMusicContentHint(null), false);
});

test("lesson room uses music-friendly capture for initial and replacement microphones", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  assert.match(room, /createLessonMicrophoneConstraints\(deviceId\)/);
  assert.match(room, /getAudioTracks\(\)\.forEach\(setMusicContentHint\)/);
  assert.match(room, /pianoOutput\.gain\.value = LESSON_AUDIO_MIX\.piano/);
  assert.match(room, /microphoneGain\.gain\.setTargetAtTime\(LESSON_AUDIO_MIX\.microphone/);
  assert.match(room, /mixedStream\.getAudioTracks\(\)\.forEach\(setMusicContentHint\)/);
  assert.doesNotMatch(room, /echoCancellation:\s*true/);
  assert.doesNotMatch(room, /noiseSuppression:\s*true/);
  assert.doesNotMatch(room, /autoGainControl:\s*true/);
});
