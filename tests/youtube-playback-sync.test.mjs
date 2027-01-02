import test from "node:test";
import assert from "node:assert/strict";
import {
  YOUTUBE_SYNC_INTERVAL_MS,
  YOUTUBE_SYNC_DRIFT_THRESHOLD_SECONDS,
  YOUTUBE_SYNC_MAX_TRANSIT_MS,
  YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT,
  YOUTUBE_CLOCK_SYNC_RETRY_INTERVAL_MS,
  YOUTUBE_CLOCK_SYNC_MAX_ATTEMPTS,
  getYouTubeClockSyncSample,
  selectYouTubeClockOffset,
  getYouTubePlaybackSyncPlan
} from "../classroom/assets/js/core/youtube-playback-sync.js";
import { validateWorkspacePayload } from "../classroom/assets/js/core/workspace-realtime.js";
import { readFileSync } from "node:fs";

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

test("initial YouTube clock sync estimates owner-minus-student offset without shared system clocks",()=>{
  assert.equal(YOUTUBE_CLOCK_SYNC_SAMPLE_COUNT,3);
  assert.equal(YOUTUBE_CLOCK_SYNC_RETRY_INTERVAL_MS,250);
  assert.equal(YOUTUBE_CLOCK_SYNC_MAX_ATTEMPTS,12);

  const t1=1_800_000_000_000;
  const sample=getYouTubeClockSyncSample({
    clientSentAt:t1,
    ownerReceivedAt:t1+5050,
    ownerSentAt:t1+5052,
    clientReceivedAt:t1+102,
    clientElapsedMs:102
  });
  assert.deepEqual(sample,{offsetMs:5000,rttMs:100});
});

test("clock offset selection uses the lowest RTT samples and a median to reject outliers",()=>{
  const estimate=selectYouTubeClockOffset([
    {offsetMs:4990,rttMs:70},
    {offsetMs:5020,rttMs:160},
    {offsetMs:5005,rttMs:90},
    {offsetMs:22000,rttMs:700}
  ]);
  assert.deepEqual(estimate,{offsetMs:5005,medianRttMs:90,sampleCount:3});
  assert.equal(selectYouTubeClockOffset([]),null);
});

test("YouTube playback transit compensation uses calibrated device clock offset",()=>{
  const now=1_800_000_001_000;
  const sentAt=1_800_000_005_800;
  const calibrated=getYouTubePlaybackSyncPlan({
    playerState:1,currentTime:40,sentAt
  },{
    now,currentTime:40.2,localState:1,clockOffsetMs:5000
  });
  assert.equal(calibrated.targetTime,40.2);
  assert.ok(Math.abs(calibrated.driftSeconds)<0.000001);

  const uncalibrated=getYouTubePlaybackSyncPlan({
    playerState:1,currentTime:40,sentAt
  },{
    now,currentTime:40,localState:1,clockOffsetMs:null
  });
  assert.equal(uncalibrated.targetTime,40);
});

test("clock sync messages and YouTube playback accept independent device wall clocks",()=>{
  const localId="11111111-1111-4111-8111-111111111111";
  const remoteId="22222222-2222-4222-8222-222222222222";
  const videoId="dQw4w9WgXcQ";
  const base=1_800_000_000_000;
  const request={
    userId:remoteId,role:"student",videoId,requestId:"clock-sync-1",
    clientSentAt:base-12000
  };
  assert.equal(validateWorkspacePayload("youtube-clock-sync-request",request,{
    localId,remoteId,remoteRole:"student"
  }),true);

  const response={
    userId:remoteId,role:"teacher",videoId,requestId:"clock-sync-1",
    clientSentAt:base-12000,ownerReceivedAt:base,ownerSentAt:base+2
  };
  assert.equal(validateWorkspacePayload("youtube-clock-sync-response",response,{
    localId,remoteId,remoteRole:"teacher"
  }),true);

  assert.equal(validateWorkspacePayload("youtube-playback",{
    userId:remoteId,role:"teacher",videoId,playerState:1,currentTime:2,sentAt:base+3600000
  },{localId,remoteId,remoteRole:"teacher"}),true);
});

test("first YouTube playback is held until clock calibration requests a fresh owner snapshot",()=>{
  const studio=readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js",import.meta.url),"utf8");
  assert.match(studio,/requestYoutubeClockSync\(videoId\)/);
  assert.match(studio,/state\.role === "student" && !state\.youtubeClockSyncReady/);
  assert.match(studio,/finishYoutubeClockSync\(state\.youtubeVideoId\)/);
  assert.match(studio,/youtube-clock-sync-request/);
  assert.match(studio,/youtube-clock-sync-response/);
  assert.match(studio,/clockOffsetMs: state\.youtubeClockOffsetMs/);
});
