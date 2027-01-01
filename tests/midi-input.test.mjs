import test from "node:test";
import assert from "node:assert/strict";
import {decodeMidiMessage,createMidiNoteTracker,createMidiInput} from "../classroom/assets/js/core/midi-input.js";
import {validateWorkspacePayload} from "../classroom/assets/js/core/workspace-realtime.js";
import {midiNoteName,midiNoteFrequency,describeMidiNote} from "../classroom/assets/js/core/midi-note.js";
import {readFileSync} from "node:fs";

test("MIDI decoder accepts piano range, channels and velocity-zero releases only",()=>{
  assert.deepEqual(decodeMidiMessage(Uint8Array.of(0x92,60,45)),{type:"on",channel:2,note:60,velocity:45});
  assert.equal(decodeMidiMessage([0x90,60,0]).type,"off");
  assert.equal(decodeMidiMessage([0x8f,108,32]).type,"off");
  for(const data of [[0x90,20,80],[0x90,109,80],[0x90,60,128],[0xf0,1,2],[0xf8],[0xe0,0,64],[0x90,60],[0x90,60,1.2],null])assert.equal(decodeMidiMessage(data),null);
});
function notes(){
  const events=[];
  const tracker=createMidiNoteTracker({onNote:(n,v,s)=>events.push(["on",n,v,s]),onRelease:(n,s)=>events.push(["off",n,s])});
  return {tracker,events};
}
test("chords, note-off and sustain are tracked separately on each channel",()=>{
  const {tracker,events}=notes();
  tracker.handle([0x90,60,15]);tracker.handle([0x90,64,120]);
  tracker.handle([0xb0,64,127]);tracker.handle([0x80,60,0]);tracker.handle([0x90,64,0]);
  tracker.handle([0x91,67,90]);tracker.handle([0x81,67,0]);
  assert.deepEqual(events,[["on",60,15,"midi:0"],["on",64,120,"midi:0"],["on",67,90,"midi:1"],["off",67,"midi:1"]]);
  tracker.handle([0xb0,64,0]);
  assert.deepEqual(events.slice(-2),[["off",60,"midi:0"],["off",64,"midi:0"]]);
});
test("sustained notes can retrigger, and panic controls release held notes",()=>{
  const {tracker,events}=notes();
  tracker.handle([0x90,60,70]);tracker.handle([0xb0,64,127]);tracker.handle([0x80,60,0]);
  tracker.handle([0x90,60,100]);tracker.handle([0xb0,121,0]);
  assert.deepEqual(events,[["on",60,70,"midi:0"],["off",60,"midi:0"],["on",60,100,"midi:0"]]);
  tracker.handle([0xb0,123,0]);tracker.releaseAll();
  assert.deepEqual(events.at(-1),["off",60,"midi:0"]);assert.equal(events.length,4);
});
class Port extends EventTarget{
  constructor(id){super();this.id=id;this.name="Test piano "+id;this.state="connected";}
  send(...data){const event=new Event("midimessage");Object.defineProperty(event,"data",{value:Uint8Array.from(data)});this.dispatchEvent(event);}
}
class Access extends EventTarget{
  constructor(ports=[]){super();this.inputs=new Map(ports.map(p=>[p.id,p]));}
  changed(){this.dispatchEvent(new Event("statechange"));}
}
function setup(ports){
  const access=new Access(ports),events=[],states=[],requests=[];
  let enabled=true;
  const controller=createMidiInput({navigatorTarget:{requestMIDIAccess:async options=>{requests.push(options);return access;}},enabled:()=>enabled,onNote:(n,v,s)=>events.push(["on",n,v,s]),onRelease:(n,s)=>events.push(["off",n,s]),onChange:state=>states.push(state)});
  return {access,events,states,requests,controller,disable(){enabled=false;controller.releaseAll();}};
}
test("no permission before explicit connect, single input selected, no SysEx",async()=>{
  const port=new Port("a"),{controller,requests,states,events}=setup([port]);
  port.send(0x90,60,80);assert.equal(events.length,0);assert.equal(requests.length,0);
  assert.equal(await controller.connect(),true);assert.deepEqual(requests,[{sysex:false}]);assert.equal(states.at(-1).selectedId,"a");
  port.send(0x90,60,80);controller.disconnect();port.send(0x90,64,80);
  assert.deepEqual(events,[["on",60,80,"midi:0"],["off",60,"midi:0"]]);assert.equal(states.at(-1).status,"idle");
});
test("multiple devices require selection; unplug and switching release old notes",async()=>{
  const a=new Port("a"),b=new Port("b"),{controller,access,events,states}=setup([a,b]);
  await controller.connect();assert.equal(states.at(-1).status,"choose");
  a.send(0x90,60,90);assert.equal(events.length,0);
  controller.select("a");a.send(0x90,60,90);controller.select("b");a.send(0x90,62,90);b.send(0x90,64,90);
  b.state="disconnected";access.changed();b.send(0x90,65,90);
  assert.deepEqual(events,[["on",60,90,"midi:0"],["off",60,"midi:0"],["on",64,90,"midi:0"],["off",64,"midi:0"]]);assert.equal(states.at(-1).status,"choose");
  controller.destroy();
});
test("empty device list can recover on hotplug; hiding piano releases notes",async()=>{
  const {controller,access,events,states,disable}=setup([]);
  await controller.connect();assert.equal(states.at(-1).status,"empty");
  const p=new Port("new");access.inputs.set(p.id,p);access.changed();assert.equal(states.at(-1).status,"choose");
  controller.select(p.id);p.send(0x90,60,85);disable();p.send(0x90,62,85);controller.destroy();
  assert.deepEqual(events,[["on",60,85,"midi:0"],["off",60,"midi:0"]]);
});
test("unsupported browser, denied access, and late permission after destroy are safe",async()=>{
  const noop=()=>{};
  const unsupported=createMidiInput({navigatorTarget:{},onNote:noop,onRelease:noop});
  assert.equal(unsupported.supported,false);assert.equal(await unsupported.connect(),false);
  let status;const denied=createMidiInput({navigatorTarget:{requestMIDIAccess:async()=>{throw Error("denied");}},onNote:noop,onRelease:noop,onChange:s=>status=s.status});
  assert.equal(await denied.connect(),false);assert.equal(status,"denied");
  const p=new Port("a");let resolve,notes=0;
  const late=createMidiInput({navigatorTarget:{requestMIDIAccess:()=>new Promise(r=>resolve=r)},onNote:()=>notes++,onRelease:noop});
  const request=late.connect();late.destroy();resolve(new Access([p]));assert.equal(await request,false);p.send(0x90,60,90);assert.equal(notes,0);
});
test("MIDI velocity and input tag are bounded by the existing Realtime validation",()=>{
  const remoteId="00000000-0000-4000-8000-000000000002",ctx={localId:"00000000-0000-4000-8000-000000000001",remoteId,remoteRole:"student"};
  const payload={userId:remoteId,midi:60};
  assert.equal(validateWorkspacePayload("piano-note-on",payload,ctx),true);
  assert.equal(validateWorkspacePayload("piano-note-on",{...payload,velocity:127,input:"midi"},ctx),true);
  for(const velocity of [0,128,1.5,"80",Infinity])assert.equal(validateWorkspacePayload("piano-note-on",{...payload,velocity},ctx),false);
  assert.equal(validateWorkspacePayload("piano-note-on",{...payload,input:"other"},ctx),false);
});
test("MIDI permission is first-party and does not enable WebUSB",()=>{
  const headers=readFileSync(new URL("../_headers",import.meta.url),"utf8");
  assert.match(headers,/Permissions-Policy:.*usb=\(\), midi=\(self\)/);
});

test("MIDI pitch mapping follows standard note numbers and frequencies",()=>{
  assert.equal(midiNoteName(21),"A0");
  assert.equal(midiNoteName(24),"C1");
  assert.equal(midiNoteName(36),"C2");
  assert.equal(midiNoteName(48),"C3");
  assert.equal(midiNoteName(60),"C4");
  assert.equal(midiNoteName(67),"G4");
  assert.equal(midiNoteName(69),"A4");
  assert.equal(midiNoteName(108),"C8");
  assert.equal(midiNoteName(127),"G9");
  assert.equal(midiNoteName(-1),null);
  assert.equal(midiNoteName(128),null);
  assert.equal(midiNoteName(60.5),null);
  assert.equal(midiNoteFrequency(69),440);
  assert.ok(Math.abs(midiNoteFrequency(60)-261.625565)<0.001);
  assert.deepEqual(describeMidiNote(48),{midi:48,note:"C3",frequencyHz:130.81});
});


test("MIDI latency ping/pong accepts only the verified peer and UUID request IDs", () => {
  const ctx = {
    localId: "00000000-0000-4000-8000-000000000001",
    remoteId: "00000000-0000-4000-8000-000000000002",
    remoteRole: "student"
  };
  const pingId = "00000000-0000-4000-8000-000000000003";
  assert.equal(validateWorkspacePayload("piano-latency-ping", { userId: ctx.remoteId, pingId }, ctx), true);
  assert.equal(validateWorkspacePayload("piano-latency-pong", { userId: ctx.remoteId, pingId }, ctx), true);
  assert.equal(validateWorkspacePayload("piano-latency-ping", { userId: ctx.remoteId, pingId: "not-a-uuid" }, ctx), false);
  assert.equal(validateWorkspacePayload("piano-latency-pong", { userId: ctx.localId, pingId }, ctx), false);
});
