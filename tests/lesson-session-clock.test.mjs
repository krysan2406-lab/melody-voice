import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLessonSessionClock, formatLessonElapsed } from "../classroom/assets/js/core/lesson-session-clock.js";

test("clock starts only after join and formats elapsed time including hours",()=>{
  let now=10000, tick, intervalCount=0, cleared=0;
  const shown=[];
  const clock=createLessonSessionClock({now:()=>now,schedule:fn=>{tick=fn;return ++intervalCount;},cancel:()=>{cleared++;},onTick:v=>shown.push(v)});
  assert.equal(clock.stop(),null);
  now+=60000;
  assert.equal(clock.start(),true);
  assert.equal(shown.at(-1),"00:00");
  now+=65000;tick();assert.equal(shown.at(-1),"01:05");
  assert.equal(clock.start(),false);
  now+=3600000;tick();assert.equal(shown.at(-1),"01:01:05");
  assert.equal(clock.stop(),3665);assert.equal(cleared,1);
  now+=60000;assert.equal(clock.stop(),3665);
  assert.equal(clock.running,false);assert.equal(intervalCount,1);
});

test("elapsed duration catches up when timers are throttled and never drops on wall-clock correction",()=>{
  let now=0;
  const clock=createLessonSessionClock({now:()=>now,schedule:()=>1,cancel:()=>{}});
  clock.start();now=120000;assert.equal(clock.elapsed(),120);
  now=90000;assert.equal(clock.elapsed(),120);
  now=125000;assert.equal(clock.stop(),125);
  assert.equal(formatLessonElapsed(0),"00:00");
  assert.equal(formatLessonElapsed(3599),"59:59");
  assert.equal(formatLessonElapsed(3600),"01:00:00");
});

test("production room starts timer on confirmed conference join and shows role-safe exit summary",()=>{
  const js=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  const html=readFileSync(new URL("../classroom/lesson.html",import.meta.url),"utf8");
  assert.match(js,/events\.CONFERENCE_JOINED[\s\S]*?sessionClock\.start\(\)/);
  assert.match(js,/async function leaveMeeting\(\{endMessage=null,completionFlow=false\}=\{\}\)[\s\S]*?const elapsed=sessionClock\.stop\(\)/);
  assert.match(js,/if\(!state\.disposed&&elapsed!==null\)\{[\s\S]*?showLessonEnded\(elapsed,endMessage\);[\s\S]*?if\(!completionFlow\)startFairTimeFinalization\(\)/);
  assert.match(js,/getRoleDashboardPath\(state\.roomData\?\.role\)/);
  assert.match(html,/id="room-session-timer" role="timer"[^>]*hidden/);
  assert.match(html,/id="lesson-ended" hidden/);
  assert.match(html,/Takk for timen/);
  assert.doesNotMatch(js,/complete_lesson|mark_lesson_completed/);
});
