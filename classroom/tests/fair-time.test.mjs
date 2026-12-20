import test from "node:test";
import assert from "node:assert/strict";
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
 const pending={student_profile_id:"a",subject:"voice",state:"tracking",source:"online",planned_ms:1800000,actual_ms:810000,finalized_at:"2026-12-19T12:00:00Z",credit_ms:0,compensated_ms:0};
 const stillLive={...pending,finalized_at:null};
 const settled={...pending,state:"settled",credit_ms:990000,compensated_ms:0};
 assert.equal(fairTimeOutstandingMs(pending),990000);
 assert.equal(fairTimeOutstandingMs(stillLive),0);
 assert.equal(fairTimeOutstandingMs(settled),990000);
 assert.equal(fairTimeBalances([pending]).get("a|voice"),990000);
});

test("package make-up debt is visible separately from purchased package balance",()=>{
 const balances=fairTimeBalances([
  {student_profile_id:"a",subject:"voice",package_id:"package-1",state:"settled",credit_ms:988871,compensated_ms:0},
  {student_profile_id:"a",subject:"voice",package_id:null,state:"settled",credit_ms:300000,compensated_ms:0}
 ]);
 assert.equal(balances.get("a|voice"),300000);
 assert.equal(fairTimeOutstandingMs({package_id:"package-1",state:"settled",credit_ms:988871,compensated_ms:0}),988871);
 assert.equal(fairTimeOutstandingMs({package_id:"package-1",state:"settled",credit_ms:988871,compensated_ms:300000}),688871);
 assert.equal(fairTimeOutstandingMs({package_id:"package-1",state:"tracking",planned_ms:1800000,actual_ms:811129,finalized_at:"2026-12-19T13:38:31Z"}),0);
});
