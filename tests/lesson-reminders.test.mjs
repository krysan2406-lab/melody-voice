import test from "node:test";
import assert from "node:assert/strict";
import {renderReminder} from "../supabase/functions/send-lesson-reminders/template.mjs";
import {readFileSync} from "node:fs";
const sample={lesson_id:"11111111-1111-1111-1111-111111111111",starts_at:"2026-12-17T17:30:00Z",duration_minutes:45,teacher_name:"Alona <script>",subject:"voice",delivery_mode:"online",timezone:"Europe/Oslo"};
test("three languages, Oslo timezone, specific safe lesson link",()=>{
 for(const [lang,title] of [["no","Timen din starter snart"],["uk","Ваш урок скоро почнеться"],["ru","Ваш урок скоро начнётся"]]){
 const e=renderReminder({...sample,locale:lang},"https://classroom-dev--melody-voice.netlify.app");assert.ok(e.subject.includes(title));assert.ok(e.text.includes("18:30"));assert.ok(e.text.includes("19:15"));assert.ok(e.text.includes("lesson_id="+sample.lesson_id));assert.ok(e.html.includes("&lt;script&gt;"));assert.ok(!e.html.includes("<script>"));assert.equal(e.html.includes('lang="'+lang+'"'),true);
 }
});
test("physical lesson uses calendar and escapes location",()=>{
 const e=renderReminder({...sample,delivery_mode:"in_person",location:"<studio>"},"https://example.com");
 assert.match(e.html,/student-calendar\.html/);assert.doesNotMatch(e.html,/lesson_id=/);assert.match(e.html,/&lt;studio&gt;/);
});
test("reminder deep link is filtered to specific lesson and preserved on login",()=>{
 const read=p=>readFileSync(new URL("../classroom/assets/js/"+p,import.meta.url),"utf8");
 assert.match(read("student-lesson-entry.js"),/rows\.find\(l=>l\.id===requestedLessonId\)\|\|null/);
 assert.match(read("student-login.js"),/student-lesson-room\.html\?lesson_id=/);
 assert.match(read("student-auth-context.js"),/student-login\.html"\+\(safeId/);
});
