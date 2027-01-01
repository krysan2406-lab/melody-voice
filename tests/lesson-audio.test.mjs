import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LESSON_AUDIO_MIX,
  createLessonMicrophoneConstraints,
  setMusicContentHint,
  clampRoomVolume,
  readLessonAudioPreferences,
  writeLessonAudioPreferences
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
  assert.match(room, /pianoSendGain\.gain\.value = LESSON_AUDIO_MIX\.piano/);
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
  assert.match(room, /setRoomGain\(state\.pianoMonitorGain, value\)/);
  assert.match(room, /applyRemoteAudioVolume\(\)/);
  assert.match(room, /audio\.volume = clampRoomVolume\(state\.remoteAudioVolume, 1\)/);
});

test("lesson audio controls are translated in all supported UI languages", () => {
  const language = readFileSync(new URL("../classroom/assets/js/language.js", import.meta.url), "utf8");
  for (const phrase of [
    "Volum i undervisningsrommet",
    "Din mikrofon",
    "Lyd fra den andre deltakeren",
    "Juster hvor høyt du hører ditt eget piano."
  ]) {
    assert.ok(language.includes(phrase), `Missing source phrase: ${phrase}`);
  }
  for (const languageKey of ["no", "uk", "ru", "en"]) {
    assert.match(language, new RegExp(`Object\\.assign\\(dictionaries\\.${languageKey}`));
  }
});

test("audio preferences are isolated by authenticated account and safely persisted locally", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value)
  };
  const teacher = { microphone: 0.8, piano: 0.35, remote: 0.7 };
  const student = { microphone: 0.55, piano: 0.9, remote: 0.4 };
  assert.equal(writeLessonAudioPreferences(storage, "teacher-user", teacher), true);
  assert.equal(writeLessonAudioPreferences(storage, "student-user", student), true);
  assert.deepEqual(readLessonAudioPreferences(storage, "teacher-user"), teacher);
  assert.deepEqual(readLessonAudioPreferences(storage, "student-user"), student);
  assert.notDeepEqual(readLessonAudioPreferences(storage, "teacher-user"), readLessonAudioPreferences(storage, "student-user"));
});

test("piano monitor volume is separate from outgoing piano send gain", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  assert.match(room, /pianoOutput\.connect\(pianoSendGain\)/);
  assert.match(room, /pianoSendGain\.connect\(mixDestination\)/);
  assert.match(room, /pianoOutput\.connect\(pianoMonitorGain\)/);
  assert.match(room, /pianoMonitorGain\.connect\(context\.destination\)/);
  assert.match(room, /setRoomGain\(state\.pianoMonitorGain, value\)/);
  assert.doesNotMatch(room, /setRoomGain\(state\.pianoOutput, value\)/);
});

test("room volume controls bind after this participant joins and loads account-local settings", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  const joinIndex = room.indexOf('conference.on(events.CONFERENCE_JOINED');
  const bindIndex = room.indexOf('unbindRoomAudioControls = bindRoomAudioControls()', joinIndex);
  assert.ok(joinIndex >= 0 && bindIndex > joinIndex);
  assert.doesNotMatch(room, /const unbindRoomAudioControls = bindRoomAudioControls\(\)/);
  assert.match(room, /state\.userId = sessionData\.session\.user\.id/);
  assert.match(room, /restoreRoomAudioPreferences\(state\.userId\)/);
});


test("separate-audio prototype keeps piano out of Jitsi and renders it locally from Realtime", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  const studio = readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../classroom/lesson.html", import.meta.url), "utf8");
  const studentEntry = readFileSync(new URL("../classroom/assets/js/student-lesson-entry.js", import.meta.url), "utf8");

  assert.match(room, /get\("audio_mode"\) === "separate"/);
  assert.match(room, /if \(state\.audioMode === "mixed"\)/);
  assert.match(room, /sourceType: state\.audioMode === "separate" \? "microphone" : "piano-mix"/);
  assert.match(room, /pianoDestination: state\.audioMode === "separate" \? state\.pianoMonitorGain : state\.pianoOutput/);
  assert.match(studio, /state\.remotePianoAudioViaMeeting = counterpart/);
  assert.match(studio, /counterpart\.audioMode !== "separate"/);
  assert.match(studio, /state\.remotePianoAudioViaMeeting === true/);
  assert.match(studio, /state\.remotePianoAudioViaMeeting === false/);
  assert.match(studio, /piano-latency-ping/);
  assert.match(studio, /piano-latency-pong/);
  assert.match(html, /id="room-midi-latency"/);
  assert.match(studentEntry, /requestedAudioMode/);
  assert.match(studentEntry, /destination\.set\("audio_mode", "separate"\)/);
});


test("audio source labels distinguish teacher voice and piano in separate mode", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../classroom/lesson.html", import.meta.url), "utf8");
  assert.match(room, /const separate = state\.audioMode === "separate"/);
  assert.match(room, /role === "student" \? copy\.teacherVoice : copy\.studentVoice/);
  assert.match(room, /Lyd fra den andre deltakeren/);
  assert.match(html, /id="room-piano-volume-description"/);
});


test("remote piano routing follows the sender's mode, not the local participant's mode", () => {
  const studio = readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js", import.meta.url), "utf8");
  assert.match(studio, /state\.remotePianoAudioViaMeeting = counterpart/);
  assert.match(studio, /counterpart\.audioMode !== "separate"/);
  assert.match(studio, /state\.remotePianoAudioViaMeeting === false[\s\S]*?playRemoteNote/);
  assert.match(studio, /state\.remotePianoAudioViaMeeting === true[\s\S]*?setRemoteNoteVisual/);
  assert.doesNotMatch(studio, /state\.audioModeCompatible/);
});


test("room volume labels follow remote sender mode, not local audio mode", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  const studio = readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js", import.meta.url), "utf8");
  assert.match(studio, /lesson-remote-audio-mode/);
  assert.match(room, /remotePianoIsSeparate = state\.remotePianoAudioViaMeeting === false/);
  assert.match(room, /role === "student" \? copy\.teacherPiano : copy\.studentPiano/);
  assert.match(room, /role === "student" \? copy\.teacherVoice : copy\.studentVoice/);
});
