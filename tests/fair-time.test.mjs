import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {fairTimeBalances,fairTimeCompletedCounts,fairTimeMinutes,fairTimeOutstandingMs,createFairTimeSession} from "../classroom/assets/js/core/fair-time.js";
test("only settled balances count, and compensation stays with student and subject",()=>{
 const r=(credit_ms,compensated_ms,state="settled",student_profile_id="a",subject="voice")=>({credit_ms,compensated_ms,state,student_profile_id,subject});
 const balances=fairTimeBalances([r(1800000,0),r(0,900000),r(0,900000,"tracking"),r(600000,0,"settled","b"),r(300000,0,"settled","a","piano")]);
 assert.equal(balances.get("a|voice"),900000);
 assert.equal(balances.get("b|voice"),600000);
 assert.equal(balances.get("a|piano"),300000);
 assert.equal(fairTimeMinutes(905000),"15");
 assert.equal(fairTimeMinutes(59000),"0");
 assert.equal(fairTimeMinutes(119000),"1");
 assert.equal(fairTimeMinutes(989000),"16");
});
test("heartbeat never sends client duration, rejoins after pause, and leaves",async()=>{
 const calls=[];let tick;const client={rpc:async(name,args)=>{calls.push([name,args]);return {data:{both_active:true,actual_ms:1000,planned_ms:2700000}};}};
 const s=createFairTimeSession({client,lessonId:"lesson",makeId:()=>"tab",schedule:f=>{tick=f;return 1;},cancel:()=>{}});
 s.start();await new Promise(setImmediate);tick();await new Promise(setImmediate);s.pause();s.start();await new Promise(setImmediate);await s.stop();
 assert.deepEqual(calls.map(x=>x[1].p_action),["join","beat","join","leave"]);
 assert.ok(calls.every(x=>Object.keys(x[1]).sort().join(",")==="p_action,p_connection_id,p_lesson_id"));
});

test("student roster counts only real Fair Time sessions confirmed by both participants",()=>{
 const rows=[
  {student_profile_id:"a",actual_ms:3600000,finalized_at:"2026-12-19T12:00:00Z",state:"tracking",source:"online"},
  {student_profile_id:"a",actual_ms:0,finalized_at:"2026-12-19T12:00:00Z",state:"tracking",source:"online"},
  {student_profile_id:"a",actual_ms:900000,finalized_at:null,state:"tracking",source:"online"},
  {student_profile_id:"a",actual_ms:1800000,finalized_at:null,state:"tracking",source:"in_person"},
  {student_profile_id:"b",actual_ms:2700000,finalized_at:null,state:"settled",source:"online"},
  {student_profile_id:"c",actual_ms:600000,finalized_at:"2026-12-19T12:00:00Z",state:"tracking",source:"online"}
 ];
 const counts=fairTimeCompletedCounts(rows,new Set(["a","b"]));
 assert.equal(counts.get("a"),2);
 assert.equal(counts.get("b"),1);
 assert.equal(counts.has("c"),false);
});

test("finalized but unsettled sessions immediately contribute their verified shortfall",()=>{
 const pending={student_profile_id:"a",subject:"voice",package_id:"package-1",compensation_only:false,state:"tracking",source:"online",planned_ms:1800000,actual_ms:810000,finalized_at:"2026-12-19T12:00:00Z",credit_ms:0,compensated_ms:0};
 const stillLive={...pending,finalized_at:null};
 const settled={...pending,state:"settled",credit_ms:990000,compensated_ms:0};
 assert.equal(fairTimeOutstandingMs(pending),990000);
 assert.equal(fairTimeOutstandingMs(stillLive),0);
 assert.equal(fairTimeOutstandingMs(settled),990000);
 assert.equal(fairTimeBalances([pending]).get("a|voice"),990000);
});

test("package-backed make-up debt is included in Fair Time owed balances",()=>{
 const packageDebt={student_profile_id:"a",subject:"voice",package_id:"package-1",state:"settled",credit_ms:990000,compensated_ms:0};
 const legacyDebt={student_profile_id:"a",subject:"voice",package_id:null,state:"settled",credit_ms:300000,compensated_ms:0};
 const balances=fairTimeBalances([packageDebt,legacyDebt]);
 assert.equal(balances.get("a|voice"),1290000);
 assert.equal(fairTimeOutstandingMs(packageDebt),990000);
 assert.equal(fairTimeOutstandingMs({...packageDebt,compensated_ms:240000}),750000);
});


test("pending Fair Time debt follows the package-only five-minute settlement rule",()=>{
 const base={student_profile_id:"a",subject:"voice",package_id:"package-1",compensation_only:false,state:"tracking",source:"online",planned_ms:1800000,finalized_at:"2027-01-01T12:00:00Z",credit_ms:0,compensated_ms:0};
 const exactlyFiveMinutesEarly={...base,actual_ms:1500000};
 const fiveMinutesAndOneSecondEarly={...base,actual_ms:1499000};
 assert.equal(fairTimeOutstandingMs(exactlyFiveMinutesEarly),0);
 assert.equal(fairTimeBalances([exactlyFiveMinutesEarly]).get("a|voice"),undefined);
 assert.equal(fairTimeOutstandingMs(fiveMinutesAndOneSecondEarly),301000);
 assert.equal(fairTimeBalances([fiveMinutesAndOneSecondEarly]).get("a|voice"),301000);
 assert.equal(fairTimeOutstandingMs({...fiveMinutesAndOneSecondEarly,package_id:null}),0);
 assert.equal(fairTimeOutstandingMs({...fiveMinutesAndOneSecondEarly,package_id:null,compensation_only:true}),0);
});


test("teacher calendar fetches every field needed to mirror server-side pending debt",()=>{
 const calendar=readFileSync(new URL("../classroom/assets/js/teacher-calendar-live.js",import.meta.url),"utf8");
 assert.ok(calendar.includes('planned_ms,compensation_only,state,credit_ms'));
 assert.ok(calendar.includes('state.fairBalances = fairTimeBalances(fairRecords)'));
});


test("student and teacher dashboards load the same updated Fair Time debt helper",()=>{
 const studentPage=readFileSync(new URL("../classroom/dashboard.html",import.meta.url),"utf8");
 const teacherPage=readFileSync(new URL("../classroom/teacher-dashboard.html",import.meta.url),"utf8");
 const version="fair-time-overview.js?v=20270101-fair-debt1";
 assert.ok(studentPage.includes(version));
 assert.ok(teacherPage.includes(version));
});
