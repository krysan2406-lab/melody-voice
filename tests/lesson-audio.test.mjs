import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LESSON_AUDIO_MIX,
  createLessonMicrophoneConstraints,
  setMusicContentHint,
  clampRoomVolume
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
  assert.match(room, /setRoomGain\(state\.microphoneGain, state\.microphoneVolume\)/);
  assert.match(room, /mixedStream\.getAudioTracks\(\)\.forEach\(setMusicContentHint\)/);
  assert.doesNotMatch(room, /echoCancellation:\s*true/);
  assert.doesNotMatch(room, /noiseSuppression:\s*true/);
  assert.doesNotMatch(room, /autoGainControl:\s*true/);
});

test("room volume values are safely clamped to the supported 0–1 range", () => {
  assert.equal(clampRoomVolume(0), 0);
  assert.equal(clampRoomVolume(0.62), 0.62);
  assert.equal(clampRoomVolume(1), 1);
  assert.equal(clampRoomVolume(-2), 0);
  assert.equal(clampRoomVolume(3), 1);
  assert.equal(clampRoomVolume("not-a-number", 0.62), 0.62);
});

test("lesson room exposes independent controls for microphone, piano, and remote playback", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../classroom/lesson.html", import.meta.url), "utf8");
  assert.match(html, /id="room-microphone-volume"/);
  assert.match(html, /id="room-piano-volume"/);
  assert.match(html, /id="room-remote-volume"/);
  assert.match(room, /setRoomGain\(state\.microphoneGain, state\.microphoneEnabled \? value : 0\)/);
  assert.match(room, /setRoomGain\(state\.pianoOutput, value\)/);
  assert.match(room, /applyRemoteAudioVolume\(\)/);
  assert.match(room, /audio\.volume = clampRoomVolume\(state\.remoteAudioVolume, 1\)/);
});

test("lesson audio controls are translated in all supported UI languages", () => {
  const language = readFileSync(new URL("../classroom/assets/js/language.js", import.meta.url), "utf8");
  for (const phrase of [
    "Volum i undervisningsrommet",
    "Din mikrofon",
    "Lyd fra den andre deltakeren",
    "Juster pianolyden som sendes til den andre deltakeren."
  ]) {
    assert.ok(language.includes(phrase), `Missing source phrase: ${phrase}`);
  }
  for (const languageKey of ["no", "uk", "ru", "en"]) {
    assert.match(language, new RegExp(`Object\\.assign\\(dictionaries\\.${languageKey}`));
  }
});
