import test from "node:test";
import assert from "node:assert/strict";
import {guides,localeFor,tourCopy,normalizeProgress,terminal,placement} from "../classroom/assets/js/core/onboarding-content.js";
import {readFileSync} from "node:fs";
const html=file=>readFileSync(new URL("../classroom/"+file,import.meta.url),"utf8");
test("role-specific guides contain only essential steps and complete translations",()=>{
 assert.equal(guides.teacher.steps.length,7);assert.equal(guides.student.steps.length,5);
 assert.equal(guides["room-teacher"].steps.length,4);assert.equal(guides["room-student"].steps.length,2);
 for(const guide of Object.values(guides))for(const step of guide.steps)for(const language of ["no","uk","ru"]){assert.equal(step[language].length,2);assert.ok(step[language].every(Boolean));}
 assert.equal(localeFor("uk-UA"),"uk");assert.equal(localeFor("ru-RU"),"ru");assert.equal(localeFor("nb-NO"),"no");
 for(const l of ["no","uk","ru"])assert.deepEqual(Object.keys(tourCopy(l)),Object.keys(tourCopy("no")));
});
test("progress validates, terminal state suppresses automatic launch",()=>{
 assert.deepEqual(normalizeProgress({step:999,status:"bad"},7),{step:7,status:"in_progress"});
 assert.deepEqual(normalizeProgress({step:-1,status:"completed"},5),{step:0,status:"completed"});
 assert.equal(terminal("completed"),true);assert.equal(terminal("skipped"),true);assert.equal(terminal("in_progress"),false);
});
test("tooltip placement remains within desktop and mobile viewport",()=>{
 for(const width of [320,390,768,1440])for(const height of [480,844,1000]){
 const card={width:Math.min(360,width-24),height:250};
 for(const target of [null,{left:5,right:230,top:30,bottom:90,height:60},{left:5,right:230,top:height-90,bottom:height-30,height:60}]){
 const p=placement(target,{width,height},card);assert.ok(p.left>=0&&p.top>=0);assert.ok(p.left+card.width<=width&&p.top+card.height<=height);
 }}
});
test("real dashboard nav targets, restart and room activation are wired",()=>{
 for(const [role,file,settings] of [["teacher","teacher-dashboard.html","teacher-settings.html"],["student","dashboard.html","settings.html"]]){
 const source=html(file);assert.ok(source.includes('data-onboarding-role="'+role+'"'));assert.ok(source.includes("onboarding-tour.js"));
 const names=role==="teacher"?["overview","calendar","students","packages","materials","messages","revenue"]:["overview","calendar","lesson-room","materials","messages"];
 const sidebar=source.match(/<aside class="sidebar"[^>]*>[\s\S]*?<\/aside>/)[0];
 const links=[...sidebar.matchAll(/<a\b[^>]*>/g)].map(m=>m[0]);
 for(const [i,{selector}] of guides[role].steps.entries()){
  const id=role+"-"+names[i];
  assert.equal(selector,'.sidebar [data-onboarding-target="'+id+'"]');
  const anchor='data-onboarding-target="'+id+'"';
  const matching=links.filter(tag=>tag.includes(anchor));
  assert.equal(matching.length,1,id);
  const expected=names[i]==="overview"?"#overview":"./"+id+".html";
  assert.ok(matching[0].includes('href="'+expected+'"'),id);
  // Simulate clean/absolute routes and changed current selection. The same anchor must survive.
  const rewritten=matching[0].replace(/href="[^"]+"/,'href="/classroom/'+id+'"').replace(" is-active","");
  assert.ok(rewritten.includes(anchor),id);
 }
 assert.equal(links.filter(tag=>tag.includes("data-onboarding-target=")).length,names.length);
 assert.ok(html(settings).includes('./'+file+'?tour=1'));
 }
 assert.match(html("lesson.html"),/data-onboarding-room/);
 assert.match(html("assets/js/lesson-native-room.js"),/melody:room-guide-ready/);
});

test("dashboard guide cards point beside their navigation targets rather than center",()=>{
 const viewport={width:1440,height:900},card={width:360,height:260};
 for(let i=0;i<7;i++){
  const target={left:20,right:242,top:205+i*77,bottom:255+i*77,height:50};
  const p=placement(target,viewport,card);
  assert.equal(p.left,target.right+20);
  assert.ok(p.top>=12&&p.top+card.height<=viewport.height-12);
 }
});
