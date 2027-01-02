import test from "node:test";
import assert from "node:assert/strict";
import {
  YOUTUBE_SYNC_INTERVAL_MS,
  YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS,
  YOUTUBE_SYNC_MAX_TRANSIT_MS,
  getYouTubePlaybackSyncPlan
} from "../classroom/assets/js/core/youtube-playback-sync.js";

test("YouTube playback snapshots are frequent enough to tighten sync correction",()=>{
  assert.equal(YOUTUBE_SYNC_INTERVAL_MS,300);
  assert.equal(YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS,0.35);
  assert.equal(YOUTUBE_SYNC_MAX_TRANSIT_MS,2000);
});

test("playing snapshots compensate for Realtime transit before comparing local playback",()=>{
  const plan=getYouTubePlaybackSyncPlan({
    playerState:1,currentTime:42.2,sentAt:10000
  },{
    now:10300,currentTime:42.1,localState:1
  });
  assert.equal(plan.targetTime,42.5);
  assert.ok(Math.abs(plan.driftSeconds-0.4)<0.000001);
  assert.equal(plan.shouldSeek,true);
  assert.equal(plan.shouldPlay,false);
  assert.equal(plan.shouldPause,false);
});

test("paused snapshots do not advance their media time by network transit",()=>{
  const plan=getYouTubePlaybackSyncPlan({
    playerState:2,currentTime:85.5,sentAt:10000
  },{
    now:10800,currentTime:84.9,localState:1
  });
  assert.equal(plan.targetTime,85.5);
  assert.equal(plan.shouldSeek,true);
  assert.equal(plan.shouldPause,true);
  assert.equal(plan.shouldPlay,false);
});

test("small drift is left alone while a remote play command starts a paused local player",()=>{
  const plan=getYouTubePlaybackSyncPlan({
    playerState:1,currentTime:12.1,sentAt:10000
  },{
    now:10100,currentTime:12.2,localState:2
  });
  assert.equal(plan.shouldSeek,false);
  assert.equal(plan.shouldPlay,true);
  assert.equal(plan.shouldPause,false);
});

test("transit compensation is clamped and malformed snapshots are rejected",()=>{
  const plan=getYouTubePlaybackSyncPlan({
    playerState:1,currentTime:4,sentAt:1000
  },{
    now:9000,currentTime:4,localState:1
  });
  assert.equal(plan.targetTime,6);
  assert.equal(plan.driftSeconds,2);
  assert.equal(getYouTubePlaybackSyncPlan({playerState:3,currentTime:0,sentAt:1000}),null);
  assert.equal(getYouTubePlaybackSyncPlan({playerState:1,currentTime:-1,sentAt:1000}),null);
  assert.equal(getYouTubePlaybackSyncPlan({playerState:1,currentTime:2,sentAt:0}),null);
});
