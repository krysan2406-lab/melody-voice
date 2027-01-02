import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORKSPACE_LAYOUTS, WORKSPACE_MODE_LAYOUTS } from "../classroom/assets/js/core/workspace-layout.js";
import { resolveLessonVideoEmbed } from "../classroom/assets/js/resource-embed.js";

test("beta lesson room joins in conversation and keeps only five menu presets",()=>{
  const html=readFileSync(new URL("../classroom/lesson.html",import.meta.url),"utf8");
  const native=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  assert.match(native,/setWorkspaceLayout\("video", false\);/);
  assert.doesNotMatch(native,/setWorkspaceLayout\(state\.roomData\?\.subject/);
  assert.deepEqual([...html.matchAll(/data-workspace-layout="([^"]+)"/g)].map(m=>m[1]),["video","notes-piano","materials","video-resource","video-notes","video-piano"]);
  assert.match(html,/data-workspace-layout="video" aria-pressed="true"/);
  assert.deepEqual(WORKSPACE_MODE_LAYOUTS,{video:"video",piano:"piano",pdf:"notes",link:"video-resource"});
  assert.equal(WORKSPACE_LAYOUTS.video.notes,false);
  assert.equal(WORKSPACE_LAYOUTS.video.piano,false);
  assert.equal(WORKSPACE_LAYOUTS.video.resource,false);
  assert.equal(WORKSPACE_LAYOUTS.notes.notes,true);
  assert.equal(WORKSPACE_LAYOUTS.piano.piano,true);
});
test("the shared materials library and YouTube resource have separate layouts",()=>{
  assert.equal(WORKSPACE_LAYOUTS.materials.materials,true);
  assert.equal(WORKSPACE_LAYOUTS.materials.resource,false);
  assert.equal(WORKSPACE_LAYOUTS.materials.label,"Materiell");
  for(const key of ["video-resource","video-notes","video-piano"]){
    assert.equal(WORKSPACE_LAYOUTS[key].resource,true);
    assert.equal(WORKSPACE_LAYOUTS[key].materials,false);
  }
  assert.equal(WORKSPACE_LAYOUTS["video-resource"].label,"Videoressurs");
  const language = readFileSync(new URL("../classroom/assets/js/language.js",import.meta.url),"utf8");
  for (const locale of ["uk","ru","en"]) {
    assert.match(language,new RegExp("Object\\.assign\\(dictionaries\\."+locale+"[\\s\\S]*?Delte filer og innsendte oppgaver"));
  }
  const tools=readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js",import.meta.url),"utf8");
  assert.doesNotMatch(tools,/ROOM_FILE_PREVIEW_ENABLED/);
  assert.match(tools,/data-room-material-open/);
});
test("shared YouTube stays echo-cancel protected and uploaded media playback notifies the mic controller",()=>{
  const studio=readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js",import.meta.url),"utf8");
  const sync=readFileSync(new URL("../classroom/assets/js/core/youtube-playback-sync.js",import.meta.url),"utf8");
  assert.match(sync,/YOUTUBE_SYNC_INTERVAL_MS = 300/);
  assert.match(sync,/YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS = 0\.35/);
  assert.match(studio,/setLocalPlaybackAudioActive\("youtube:" \+ videoId, true\)/);
  assert.match(studio,/if \(event\.data === 1\)[\s\S]*?setLocalPlaybackAudioActive\("youtube:" \+ videoId, true\)/);
  assert.match(studio,/if \(state\.youtubeVideoId\) setLocalPlaybackAudioActive\("youtube:" \+ state\.youtubeVideoId, false\)/);
  assert.match(studio,/state\.youtubePlaybackOwner !== state\.userId/);
  assert.match(studio,/payload\.videoId === state\.youtubeVideoId/);
  assert.match(studio,/MATERIAL_SYNC_INTERVAL_MS = 1000/);
  assert.match(studio,/setLocalPlaybackAudioActive\(sourceId, !media\.paused && !media\.ended\)/);
  assert.match(studio,/setLocalPlaybackAudioActive\("material:" \+ state\.activeMediaId, false\)/);
});

test("lesson video accepts only valid YouTube videos",()=>{
  for(const url of ["https://youtu.be/dQw4w9WgXcQ","https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90","https://youtube.com/shorts/dQw4w9WgXcQ"]){
    assert.equal(resolveLessonVideoEmbed(url).type,"youtube");
  }
  for(const url of ["https://example.com/video","https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ","https://youtu.be/invalid","http://youtu.be/dQw4w9WgXcQ","javascript:alert(1)"]){
    assert.throws(()=>resolveLessonVideoEmbed(url));
  }
});

test("native room listens for Jitsi track mute changes and updates the participant tile",()=>{
  const native=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  assert.match(native,/conference\.on\(events\.TRACK_MUTE_CHANGED,\s*\(track\)\s*=>\s*\{\s*syncVideoTrackState\(track, state\.tiles\);\s*\}\)/);
  assert.match(native,/syncVideoTrackState\(track, state\.tiles\);/);
  assert.match(native,/cameraOff\.textContent = "Kameraet er av"/);
});

test("lesson piano initialization uses the mapped pitch label and has no stale octave reference",()=>{
  const tools=readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js",import.meta.url),"utf8");
  const start=tools.indexOf("function buildPiano()");
  assert.notEqual(start,-1);
  const next=tools.indexOf("\nfunction ",start+20);
  const build=tools.slice(start,next<0?tools.length:next);
  assert.ok(build.includes("const pitch = midiNoteName(midi);"));
  assert.ok(build.includes("label.textContent = pitch;"));
  assert.equal(build.includes('label.textContent = `C${octave}`;'),false);
});

test("piano black keys use actual rendered white and black key widths, not unresolved clamp variables",()=>{
  const tools=readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js",import.meta.url),"utf8");
  const start=tools.indexOf("const layoutBlackKeys = () =>");
  assert.notEqual(start,-1);
  const end=tools.indexOf("\n  };",start)+5;
  const layout=tools.slice(start,end);
  assert.match(layout,/whiteNotes\[0\]\?\.button\.getBoundingClientRect\(\)\.width/);
  assert.match(layout,/blackNotes\[0\]\?\.getBoundingClientRect\(\)\.width/);
  assert.doesNotMatch(layout,/getComputedStyle\(viewport\)\.getPropertyValue/);
});


test("teacher can finish a lesson from the room using the existing completion and accounting RPC",()=>{
  const html=readFileSync(new URL("../classroom/lesson.html",import.meta.url),"utf8");
  const native=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  assert.match(html,/id="lesson-complete-live"/);
  assert.match(html,/id="lesson-complete-ended"/);
  assert.match(native,/state\.roomData\?\.role !== "teacher"/);
  assert.match(native,/supabase\.rpc\("complete_teacher_lesson", \{ p_lesson_id: lessonId \}\)/);
  assert.match(native,/startFairTimeFinalization\(\{ maxWait: 45000, restart: true \}\)/);
  assert.match(native,/state\.lessonStatusChannel = supabase[\s\S]*?table: "lessons"[\s\S]*?payload\?\.new\?\.status !== "completed"/);
  assert.doesNotMatch(native,/\.from\("lessons"\)\s*\.update\(\s*\{\s*status:\s*["']completed/);
  assert.doesNotMatch(native,/from\("lesson_package_ledger"\)/);
});


test("student closes Fair Time presence after the teacher leaves, while allowing a short reconnect grace period",()=>{
  const native=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  assert.match(native,/conference\.on\(events\.USER_LEFT,[\s\S]*?state\.roomData\?\.role !== "student"/);
  assert.match(native,/state\.remoteUserLeftTimer = window\.setTimeout\([\s\S]*?10000\)/);
  assert.match(native,/leaveMeeting\(\{ endMessage: "Læreren har forlatt undervisningsrommet\." \}\)/);
  assert.match(native,/function clearRemoteParticipantGraceTimer\(\)/);
  assert.match(native,/state\.fairTime\?\.stop\(\)/);
});


test("teacher departure and disconnect grace messages are translated in every supported language",()=>{
  const language=readFileSync(new URL("../classroom/assets/js/language.js",import.meta.url),"utf8");
  for(const locale of ["uk","ru","en"]){
    assert.match(language,new RegExp("Object\\.assign\\(dictionaries\\."+locale+"[\\s\\S]*?Læreren er frakoblet"));
    assert.match(language,new RegExp("Object\\.assign\\(dictionaries\\."+locale+"[\\s\\S]*?Læreren har forlatt undervisningsrommet"));
  }
});
