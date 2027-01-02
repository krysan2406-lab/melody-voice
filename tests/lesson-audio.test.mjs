import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LESSON_AUDIO_MIX,
  LESSON_AUDIO_CONTEXT_LATENCY_HINT_SECONDS,
  collectLessonAudioRuntimeDiagnostics,
  LESSON_AUDIO_JITTER_BUFFER_TARGET_MS,
  LESSON_AUDIO_MAX_BITRATE_BPS,
  applyLessonAudioJitterBufferTarget,
  applyLessonAudioSenderBitrateLimit,
  createLessonMicrophoneConstraints,
  setMusicContentHint,
  clampRoomVolume,
  readLessonAudioPreferences,
  writeLessonAudioPreferences,
  createLessonPlaybackEchoController
} from "../classroom/assets/js/core/lesson-audio.js";

test("lesson microphone capture preserves the selected device and applies the right echo mode", () => {
  const standard = createLessonMicrophoneConstraints("  microphone-123  ", "mixed");
  assert.deepEqual(standard, {
    audio: {
      deviceId: { exact: "microphone-123" },
      echoCancellation: "remote-only",
      noiseSuppression: false,
      autoGainControl: false
    },
    video: false
  });

  const professional = createLessonMicrophoneConstraints("microphone-123", "separate");
  assert.equal(professional.audio.echoCancellation, "all");
  const professionalHeadphones = createLessonMicrophoneConstraints("microphone-123", "separate", true, {}, true);
  assert.equal(professionalHeadphones.audio.echoCancellation, "remote-only");
  assert.equal(professional.audio.noiseSuppression, false);
  assert.equal(professional.audio.autoGainControl, false);

  const defaultDevice = createLessonMicrophoneConstraints("");
  assert.equal("deviceId" in defaultDevice.audio, false);
  assert.equal(defaultDevice.audio.echoCancellation, "remote-only");

  assert.equal(createLessonMicrophoneConstraints("", "mixed", true).audio.echoCancellation, "all");
  assert.equal(createLessonMicrophoneConstraints("", "separate", false).audio.echoCancellation, "all");
  assert.equal(createLessonMicrophoneConstraints("", "separate", true).audio.echoCancellation, "all");
  assert.equal(createLessonMicrophoneConstraints("", "mixed", true, {}, true).audio.echoCancellation, "remote-only");

  const lowLatency = createLessonMicrophoneConstraints("", "mixed", false, { latency: true });
  assert.deepEqual(lowLatency.audio.latency, { ideal: 0.01 });
  assert.equal(lowLatency.audio.echoCancellation, "remote-only");
  assert.equal("latency" in createLessonMicrophoneConstraints("", "mixed", false, { latency: false }).audio, false);
});

test("lesson audio mix keeps microphone at unity and lowers piano without attenuating the voice bus", () => {
  assert.equal(LESSON_AUDIO_MIX.microphone, 1);
  assert.ok(LESSON_AUDIO_MIX.piano > 0.5 && LESSON_AUDIO_MIX.piano < 0.88);
});
test("echo cancellation updates retain the low-latency microphone capture constraint", async () => {
  const calls = [];
  const track = {
    readyState: "live",
    async applyConstraints(constraints) { calls.push(constraints); },
    getSettings: () => ({ echoCancellation: "all" })
  };
  const controller = createLessonPlaybackEchoController({
    getTrack: () => track,
    getAudioMode: () => "mixed",
    getAdditionalConstraints: () => ({ latency: { ideal: 0.01 } })
  });

  await controller.sync();
  await controller.setSource("youtube:karaoke", true);
  await controller.setSource("youtube:karaoke", false);

  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.latency?.ideal === 0.01));
  assert.deepEqual(calls.map(call => call.echoCancellation), ["remote-only", "all", "remote-only"]);
});

test("local synchronized playback switches microphone capture to all-system echo cancellation and restores the music mode", async () => {
  const calls = [];
  const track = {
    readyState: "live",
    settings: { echoCancellation: "remote-only" },
    async applyConstraints(constraints) {
      calls.push(constraints);
      this.settings.echoCancellation = constraints.echoCancellation;
    },
    getSettings() { return this.settings; }
  };
  const controller = createLessonPlaybackEchoController({
    getTrack: () => track,
    getAudioMode: () => "mixed"
  });

  await controller.sync();
  assert.equal(calls.at(-1).echoCancellation, "remote-only");
  await controller.setSource("youtube:lesson-video", true);
  assert.equal(calls.at(-1).echoCancellation, "all");
  assert.equal(calls.at(-1).noiseSuppression, false);
  assert.equal(calls.at(-1).autoGainControl, false);
  assert.equal(controller.isPlaybackActive(), true);

  await controller.setSource("youtube:lesson-video", false);
  assert.equal(calls.at(-1).echoCancellation, "remote-only");
  assert.equal(controller.isPlaybackActive(), false);
});

test("explicit headphone mode keeps remote-only echo cancellation in Standard and Professional", async () => {
  const calls = [];
  const track = {
    readyState: "live",
    async applyConstraints(constraints) { calls.push(constraints); },
    getSettings: () => ({ echoCancellation: "all" })
  };
  const controller = createLessonPlaybackEchoController({
    getTrack: () => track,
    getAudioMode: () => "separate",
    getEchoCancellationMode: () => "remote-only"
  });
  await controller.sync();
  assert.equal(calls[0].echoCancellation, "remote-only");
  await controller.setSource("material:audio", false);
  assert.equal(calls.length, 1);
});

test("local playback echo controller falls back to browser-managed echo cancellation when all-mode is rejected", async () => {
  const calls = [];
  const track = {
    readyState: "live",
    current: "remote-only",
    async applyConstraints(constraints) {
      calls.push(constraints);
      if (constraints.echoCancellation === "all") throw new Error("mode unsupported");
      this.current = constraints.echoCancellation;
    },
    getSettings() { return { echoCancellation: this.current === true ? true : this.current }; }
  };
  const controller = createLessonPlaybackEchoController({
    getTrack: () => track,
    getAudioMode: () => "mixed"
  });
  await controller.setSource("youtube:lesson-video", true);
  assert.deepEqual(calls.map(call => call.echoCancellation), ["all", true]);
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
  const audio = readFileSync(new URL("../classroom/assets/js/core/lesson-audio.js", import.meta.url), "utf8");
  assert.match(room, /buildLessonMicrophoneConstraints\(deviceId\)/);
  assert.match(room, /getSupportedConstraints\?\.\(\)/);
  assert.match(audio, /supportedConstraints\?\.latency === true/);
  assert.match(room, /lesson-local-playback-audio/);
  assert.match(room, /playbackEchoController\.sync\(\)/);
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
  assert.match(html, /id="room-remote-piano-volume"/);
  assert.match(room, /setRoomGain\(state\.remotePianoGain, value\)/);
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
  const teacher = { microphone: 0.8, piano: 0.35, remote: 0.7, remotePiano: 0.6 };
  const student = { microphone: 0.55, piano: 0.9, remote: 0.4, remotePiano: 0.85 };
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
  assert.match(room, /remotePianoDestination: state\.remotePianoGain/);
  assert.match(studio, /remotePianoInstrument: null/);
  assert.match(studio, /SampleLoader\(state\.audioContext\)/);
  assert.match(studio, /destination: state\.remotePianoDestination \|\| state\.audioContext\.destination/);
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
  assert.match(room, /remotePianoIsSeparate = state\.remotePianoAudioViaMeeting === false/);
  assert.match(room, /pianoLabel\.textContent = copy\.ownPiano/);
  assert.match(room, /role === "student" \? copy\.teacherVoice : copy\.studentVoice/);
  assert.match(room, /remotePianoControl\.hidden = !remotePianoIsSeparate/);
  assert.match(html, /id="room-piano-volume-description"/);
  assert.match(html, /id="prejoin-audio-mode"/);
  assert.match(html, /Professional Audio Mode/);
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


test("Professional Audio keeps local and remote piano levels on independent Web Audio destinations", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  const studio = readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js", import.meta.url), "utf8");
  assert.match(room, /const remotePianoGain = context\.createGain\(\)/);
  assert.match(room, /remotePianoGain\.connect\(context\.destination\)/);
  assert.match(room, /setRoomGain\(state\.pianoMonitorGain, value\)/);
  assert.match(room, /setRoomGain\(state\.remotePianoGain, value\)/);
  assert.match(studio, /function pianoInstrumentForSource\(sourceUserId\)/);
  assert.match(studio, /sourceUserId === state\.userId/);
  assert.match(studio, /state\.remotePianoInstrument = SplendidGrandPiano/);
  assert.match(studio, /state\.pianoInstrument = SplendidGrandPiano/);
});

test("Professional Audio selector describes microphone-captured acoustic piano limitation", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../classroom/lesson.html", import.meta.url), "utf8");
  assert.match(html, /id="prejoin-audio-mode-hint"/);
  assert.match(room, /Professional sends the microphone directly, bypassing the Web Audio mixer/);
  assert.match(room, /Professional передає мікрофон напряму, оминаючи аудіомікшер Web Audio/);
  assert.match(room, /Use headphones for the lowest latency/);
});

test("headphone output preference is exposed for both audio profiles", () => {
  const html = readFileSync(new URL("../classroom/lesson.html", import.meta.url), "utf8");
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  assert.match(html, /id="prejoin-audio-output"/);
  assert.match(html, /option value="headphones"/);
  assert.match(room, /getEchoCancellationMode:\s*\(\) =>/);
  assert.match(room, /\$\("prejoin-audio-output"\)\?\.value === "headphones"/);
  assert.match(room, /getSupportedLessonMicrophoneConstraints\(\),\s*\$\("prejoin-audio-output"\)\?\.value === "headphones"/);
});

test("Professional Audio sends the native microphone track directly to Jitsi", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  assert.match(room, /createJitsiAudioTrackFromStream\(state\.microphoneStream, "microphone"\)/);
  assert.match(room, /state\.audioMode === "separate"[\s\S]*?state\.microphoneStream\?\.getAudioTracks/);
  assert.match(room, /await state\.conference\.replaceTrack\(previousTrack, nextTrack\)/);
  assert.match(room, /state\.directMicrophoneTrack = true/);
  assert.match(room, /state\.microphoneStream\?\.getAudioTracks\(\)\.forEach\(track => \{ track\.enabled = enabled; \}\)/);
  assert.match(room, /Mic route \$\{outgoingRoute\}/);
  assert.match(room, /microphoneVolumeInput\.disabled = directMicrophone/);
});

test("Professional Audio diagnostics use the active Jitsi peer connection stats and actual microphone settings", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  assert.match(room, /getActivePeerConnection\?\.\(\)/);
  assert.match(room, /peerConnection\.getStats/);
  assert.match(room, /microphoneTrack:\s*state\.microphoneStream/);
  const audio = readFileSync(new URL("../classroom/assets/js/core/lesson-audio.js", import.meta.url), "utf8");
  assert.match(audio, /microphoneTrack\?\.getSettings\?\.\(\)/);
  assert.match(room, /packetsLost/);
  assert.match(room, /currentRoundTripTime/);
  assert.match(room, /MIDI rundturstid|MIDI round-trip/);
});

test("Professional Audio dispatches MIDI notes before local sample loading and without ACK serialization", () => {
  const studio = readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js", import.meta.url), "utf8");
  assert.doesNotMatch(studio, /pianoBroadcastQueue/);
  assert.match(studio, /function broadcastPiano\(event, payload\)\s*\{[\s\S]*?return broadcast\(event, payload\);/);
  const noteOnStart = studio.indexOf("async function pianoNoteOn");
  const noteOnSend = studio.indexOf('void broadcastPiano("piano-note-on"', noteOnStart);
  const audioWait = studio.indexOf("await ensureAudio()", noteOnStart);
  assert.ok(noteOnStart >= 0 && noteOnSend > noteOnStart && audioWait > noteOnSend);
  assert.match(studio, /void broadcastPiano\("piano-note-off"/);
});

test("Professional Audio diagnostics expose average inbound jitter-buffer delay", () => {
  const room = readFileSync(new URL("../classroom/assets/js/lesson-native-room.js", import.meta.url), "utf8");
  assert.match(room, /jitterBufferDelay/);
  assert.match(room, /jitterBufferEmittedCount/);
  assert.match(room, /copy\.jitterBuffer/);
});

test("incoming audio jitter buffer uses a guarded target with a legacy playout fallback",()=>{
  assert.equal(LESSON_AUDIO_JITTER_BUFFER_TARGET_MS,30);
  const modern={jitterBufferTarget:160};
  assert.equal(applyLessonAudioJitterBufferTarget(modern),true);
  assert.equal(modern.jitterBufferTarget,30);

  const legacy={playoutDelayHint:0.16};
  assert.equal(applyLessonAudioJitterBufferTarget(legacy),true);
  assert.equal(legacy.playoutDelayHint,0.03);

  assert.equal(applyLessonAudioJitterBufferTarget({},30),false);
  assert.equal(applyLessonAudioJitterBufferTarget(modern,10),false);
  assert.equal(applyLessonAudioJitterBufferTarget(modern,5000),false);
});

test("mixed audio sender allows a higher Opus bitrate without replacing browser parameters",async()=>{
  assert.equal(LESSON_AUDIO_MAX_BITRATE_BPS,96000);
  let received=null;
  const sender={
    getParameters(){return {transactionId:"test",encodings:[{}]};},
    async setParameters(parameters){received=parameters;}
  };
  assert.equal(await applyLessonAudioSenderBitrateLimit(sender),true);
  assert.equal(received.encodings[0].maxBitrate,96000);
  assert.equal(received.transactionId,"test");

  const alreadyHigher={
    getParameters(){return {encodings:[{maxBitrate:128000}]};},
    async setParameters(){throw new Error("Should not lower an existing bitrate cap.");}
  };
  assert.equal(await applyLessonAudioSenderBitrateLimit(alreadyHigher),true);
  assert.equal(await applyLessonAudioSenderBitrateLimit(null),false);
});

test("JaaS audio tuning unwraps TraceablePeerConnection to native RTP senders and receivers",()=>{
  const room=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  assert.equal([...room.matchAll(/activePeerConnection\?\.peerconnection \|\| activePeerConnection/g)].length,3);
  assert.match(room,/applyRemoteAudioLatencyTarget\(track\)/);
  assert.match(room,/void applyMixedAudioSenderQuality\(\)/);
});

test("live voice playout target is reapplied when Jitsi switches between JVB and P2P",()=>{
  const room=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  assert.match(room,/remoteAudioTracks: new Map\(\)/);
  assert.match(room,/state\.remoteAudioTracks\.set\(trackId, track\)/);
  assert.match(room,/state\.remoteAudioTracks\.delete\(trackId\)/);
  assert.match(room,/events\.P2P_STATUS[\s\S]*?applyRemoteAudioLatencyTarget\(track\)/);
  assert.match(room,/latencyHint: LESSON_AUDIO_CONTEXT_LATENCY_HINT_SECONDS/);
});

test("live voice diagnostics expose actual, target and minimum jitter buffer plus microphone latency",()=>{
  const room=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  assert.match(room,/jitterBufferTargetDelay/);
  assert.match(room,/jitterBufferMinimumDelay/);
  const audio = readFileSync(new URL("../classroom/assets/js/core/lesson-audio.js", import.meta.url), "utf8");
  assert.match(audio,/microphoneSettings\.latency/);
  assert.match(room,/state\.audioStatsPrevious\.get\(item\.id\)/);
  assert.match(room,/state\.audioStatsPrevious\.set\(item\.id/);
  assert.match(room,/audioDiagnostics\.hidden = false/);
  assert.match(room,/Lydforsinkelse/);
  assert.match(room,/Audio latency/);
  assert.match(room,/state\.conference\.isP2PActive\(\) \? "P2P" : "JVB"/);
  assert.match(room,/localCandidate\?\.candidateType/);
  assert.match(room,/remoteCandidate\?\.candidateType/);
  assert.match(room,/receiverDetails\.receivers/);
  assert.match(room,/receiver\.actualTargetMs/);
  assert.doesNotMatch(room,/if \(state\.audioMode === "separate"\) \{\s*void updateProfessionalAudioDiagnostics/);
});


test("AudioContext requests a bounded low-latency target and reports actual browser values", () => {
  assert.equal(LESSON_AUDIO_CONTEXT_LATENCY_HINT_SECONDS, 0.01);
  const snapshot = collectLessonAudioRuntimeDiagnostics({
    navigatorLike: {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0",
      mediaDevices: { getSupportedConstraints: () => ({ latency: true, echoCancellation: true }) }
    },
    audioContext: {
      state: "running",
      sampleRate: 48000,
      latencyHint: 0.01,
      baseLatency: 0.012,
      outputLatency: 0.024
    },
    microphoneTrack: {
      getSettings: () => ({
        latency: 0.01,
        sampleRate: 48000,
        channelCount: 1,
        echoCancellation: "remote-only",
        noiseSuppression: false,
        autoGainControl: false
      })
    },
    receiver: { jitterBufferTarget: 30 }
  });
  assert.equal(snapshot.browser, "Edge / Blink");
  assert.equal(snapshot.microphone.latencyConstraintSupported, true);
  assert.equal(snapshot.microphone.latencyMs, 10);
  assert.equal(snapshot.microphone.sampleRate, 48000);
  assert.equal(snapshot.audioContext.baseLatencyMs, 12);
  assert.equal(snapshot.audioContext.outputLatencyMs, 24);
  assert.equal(snapshot.receiver.jitterBufferTargetSupported, true);
});

test("audio diagnostics feature-detect Safari/WebKit and tolerate unavailable latency APIs", () => {
  const safari = collectLessonAudioRuntimeDiagnostics({
    navigatorLike: {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 Version/27.0 Safari/605.1.15",
      mediaDevices: { getSupportedConstraints: () => ({ echoCancellation: true }) }
    },
    audioContext: { state: "running", sampleRate: 44100 },
    microphoneTrack: { getSettings: () => ({ sampleRate: 44100 }) },
    receiver: {}
  });
  assert.equal(safari.browser, "Safari / WebKit");
  assert.equal(safari.microphone.latencyConstraintSupported, false);
  assert.equal(safari.microphone.latencyMs, null);
  assert.equal(safari.audioContext.baseLatencyMs, null);
  assert.equal(safari.receiver.jitterBufferTargetSupported, false);
  assert.equal(safari.receiver.playoutDelayHintSupported, false);

  const iosEdge = collectLessonAudioRuntimeDiagnostics({
    navigatorLike: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1 EdgiOS/159.0 Safari/605.1" }
  });
  assert.equal(iosEdge.browser, "Edge / WebKit");
});

test("Playwright browser matrix covers Chromium, Firefox, desktop WebKit and mobile WebKit", () => {
  const config = readFileSync(new URL("../playwright.config.mjs", import.meta.url), "utf8");
  assert.match(config, /name: 'chromium'/);
  assert.match(config, /name: 'firefox'/);
  assert.match(config, /name: 'webkit-desktop'/);
  assert.match(config, /name: 'webkit-mobile'/);
});
