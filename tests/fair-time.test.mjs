import test from "node:test";
import assert from "node:assert/strict";
import {fairTimeBalances,fairTimeMinutes,createFairTimeSession} from "../classroom/assets/js/core/fair-time.js";
test("only settled balances count, and compensation stays with student and subject",()=>{
 const r=(credit_ms,compensated_ms,state="settled",student_profile_id="a",subject="voice")=>({credit_ms,compensated_ms,state,student_profile_id,subject});
 const balances=fairTimeBalances([r(1800000,0),r(0,900000),r(0,900000,"tracking"),r(600000,0,"settled","b"),r(300000,0,"settled","a","piano")]);
 assert.equal(balances.get("a|voice"),900000);
 assert.equal(balances.get("b|voice"),600000);
 assert.equal(balances.get("a|piano"),300000);
 assert.equal(fairTimeMinutes(905000),"15:05");
});
test("heartbeat never sends client duration, rejoins after pause, and leaves",async()=>{
 const calls=[];let tick;const client={rpc:async(name,args)=>{calls.push([name,args]);return {data:{both_active:true,actual_ms:1000,planned_ms:2700000}};}};
 const s=createFairTimeSession({client,lessonId:"lesson",makeId:()=>"tab",schedule:f=>{tick=f;return 1;},cancel:()=>{}});
 s.start();await new Promise(setImmediate);tick();await new Promise(setImmediate);s.pause();s.start();await new Promise(setImmediate);await s.stop();
 assert.deepEqual(calls.map(x=>x[1].p_action),["join","beat","join","leave"]);
 assert.ok(calls.every(x=>Object.keys(x[1]).sort().join(",")==="p_action,p_connection_id,p_lesson_id"));
});
