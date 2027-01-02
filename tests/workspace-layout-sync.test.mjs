import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWorkspaceLayoutSync } from "../classroom/assets/js/core/workspace-layout-sync.js";
import { validateWorkspacePayload, validWorkspacePresence } from "../classroom/assets/js/core/workspace-realtime.js";
import { WORKSPACE_LAYOUT_IDS } from "../classroom/assets/js/core/workspace-layout.js";

function harness(){
  let now=1000, id=0;
  const timers=new Map(), log=[];
  function peer(role, timestamp=0, connected=true){
    const state={role,userId:role,currentLayout:"video",layoutUpdatedAt:timestamp,connected,destroyed:false};
    const p={state,remote:null,fail:0,applied:[]};
    p.sync=createWorkspaceLayoutSync({state,now:()=>now,schedule:(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id;},cancel:key=>timers.delete(key),
      onRemote:layout=>p.applied.push(layout),
      send:async(event,payload)=>{
        log.push({role,event,payload});
        if(p.fail>0&&event==="workspace-layout"){p.fail--;return false;}
        if(p.remote?.state.connected){
          if(event==="workspace-layout")p.remote.sync.receive(payload.layout,payload.layoutUpdatedAt);
          if(event==="workspace-state-request")p.remote.sync.publishCurrent();
        }
        return true;
      }
    });
    return p;
  }
  async function advance(ms){
    const end=now+ms;
    await Promise.resolve();
    for(;;){
      const next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
      if(!next)break;
      now=next[1].at;timers.delete(next[0]);next[1].fn();
      await Promise.resolve();await Promise.resolve();
    }
    now=end;
    await Promise.resolve();
  }
  return {peer,advance,log,connect(a,b){a.remote=b;b.remote=a;}};
}

test("every teacher preset and toolbar mode reaches the student; >5 rapid switches do not use Presence",async()=>{
  const h=harness(),t=h.peer("teacher",1000),s=h.peer("student");
  h.connect(t,s);t.sync.resume();s.sync.resume();await h.advance(300);
  const sequence=["piano","notes","materials","notes","piano","video","notes-piano","video-notes","video-piano","video-resource","materials","piano","video"];
  for(const layout of sequence){
    assert.equal(t.sync.select(layout),true);
    await h.advance(150);
    assert.equal(s.state.currentLayout,layout);
  }
  assert.deepEqual(s.applied,sequence);
  assert.ok(h.log.every(e=>["workspace-layout","workspace-state-request"].includes(e.event)));
  assert.equal(s.sync.select("notes"),true);await h.advance(150);
  assert.equal(t.state.currentLayout,"notes");
});

test("fast burst is coalesced and old packets cannot undo the last selection",async()=>{
  const h=harness(),t=h.peer("teacher",1000),s=h.peer("student");
  h.connect(t,s);
  for(let i=0;i<40;i++)t.sync.select(i%2?"piano":"notes");
  t.sync.select("video-piano");await h.advance(150);
  assert.equal(s.state.currentLayout,"video-piano");
  assert.equal(h.log.length,1);
  assert.equal(s.sync.receive("notes",1000),false);
  assert.equal(s.state.currentLayout,"video-piano");
});

test("late join and reconnect request the newest layout; disconnected teacher can still choose",async()=>{
  const h=harness(),t=h.peer("teacher",1000),s=h.peer("student",0,false);h.connect(t,s);
  t.sync.select("notes-piano");await h.advance(150);
  s.state.connected=true;s.sync.resume();await h.advance(300);
  assert.equal(s.state.currentLayout,"notes-piano");
  t.state.connected=false;t.sync.pause();
  assert.equal(t.sync.select("materials"),true);
  await h.advance(300);assert.equal(s.state.currentLayout,"notes-piano");
  t.state.connected=true;t.sync.resume();await h.advance(300);
  assert.equal(s.state.currentLayout,"materials");
});

test("transient broadcast failure retries latest layout; destroy cancels pending work",async()=>{
  const h=harness(),t=h.peer("teacher",1000),s=h.peer("student");h.connect(t,s);
  t.fail=1;t.sync.select("piano");await h.advance(150);
  assert.equal(s.state.currentLayout,"video");
  await h.advance(500);assert.equal(s.state.currentLayout,"piano");
  t.sync.select("notes");t.sync.destroy();await h.advance(1000);
  assert.equal(s.state.currentLayout,"piano");
});

test("production wiring publishes presence only on subscription and does not lock toolbar on realtime failure",()=>{
  const native=readFileSync(new URL("../classroom/assets/js/lesson-native-room.js",import.meta.url),"utf8");
  const tools=readFileSync(new URL("../classroom/assets/js/lesson-studio-tools.js",import.meta.url),"utf8");
  assert.match(native,/function canUseWorkspaceModes\(\) \{[\s\S]*?Boolean\(state\.studioTools\);/);
  assert.match(native,/layoutToggle\.disabled = !enabled;/);
  assert.equal([...tools.matchAll(/trackWorkspacePresence\(\)/g)].length,2); // declaration + subscribe
  assert.match(tools,/event: "workspace-state-request"/);
  assert.match(tools,/broadcastLayout\(layout\) \{\s*return layoutSync\?\.select\(layout\);/);
  assert.doesNotMatch(tools,/Oppsettet ble endret lokalt, men kunne ikke synkroniseres/);
});

test("workspace layout validator accepts every canonical layout, including video-resource",()=>{
  const localId="11111111-1111-4111-8111-111111111111";
  const remoteId="22222222-2222-4222-8222-222222222222";
  const timestamp=Date.now();
  for(const layout of WORKSPACE_LAYOUT_IDS){
    const payload={userId:remoteId,role:"teacher",layout,layoutUpdatedAt:timestamp};
    assert.equal(validateWorkspacePayload("workspace-layout",payload,{localId,remoteId,remoteRole:"teacher"}),true,layout+" broadcast");
    assert.equal(validWorkspacePresence({
      userId:remoteId,role:"teacher",audioMode:"mixed",mode:null,modeUpdatedAt:0,
      layout,layoutUpdatedAt:timestamp
    },localId,remoteId,"teacher"),true,layout+" presence");
  }
  assert.equal(validateWorkspacePayload("workspace-layout",{
    userId:remoteId,role:"teacher",layout:"unsupported-layout",layoutUpdatedAt:timestamp
  },{localId,remoteId,remoteRole:"teacher"}),false);
});
