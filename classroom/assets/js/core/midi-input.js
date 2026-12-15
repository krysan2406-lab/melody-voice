// Input only: no output, SysEx or transmission of device identifiers.
export function decodeMidiMessage(data) {
  if(!data||data.length!==3||!Array.from(data).every(Number.isInteger))return null;
  const [status,a,b]=data;
  if(status<0x80||status>=0xf0||a<0||a>127||b<0||b>127)return null;
  const type=status&0xf0,channel=status&15;
  if((type===0x80||type===0x90)&&a>=21&&a<=108)
    return {type:type===0x90&&b>0?"on":"off",channel,note:a,velocity:b};
  if(type===0xb0&&[64,120,121,123].includes(a))return {type:"control",channel,controller:a,value:b};
  return null;
}
export function createMidiNoteTracker({onNote,onRelease}){
  const channels=Array.from({length:16},()=>({pedal:false,held:new Set(),sounding:new Set()}));
  function release(channel,note){
    if(channels[channel].sounding.delete(note))onRelease(note,"midi:"+channel);
  }
  function clear(channel){
    const c=channels[channel];c.held.clear();c.pedal=false;
    for(const note of [...c.sounding])release(channel,note);
  }
  function liftPedal(channel){
    const c=channels[channel];c.pedal=false;
    for(const note of [...c.sounding])if(!c.held.has(note))release(channel,note);
  }
  return {
    handle(data){
      const event=decodeMidiMessage(data);if(!event)return;
      const {channel,note,velocity}=event,c=channels[channel];
      if(event.type==="on"){
        if(c.sounding.has(note))release(channel,note);
        c.held.add(note);c.sounding.add(note);onNote(note,velocity,"midi:"+channel);
      }else if(event.type==="off"){
        c.held.delete(note);if(!c.pedal)release(channel,note);
      }else if(event.controller===64){
        if(event.value>=64)c.pedal=true;else liftPedal(channel);
      }else if(event.controller===121)liftPedal(channel);
      else clear(channel);
    },
    releaseAll(){for(let channel=0;channel<16;channel++)clear(channel);}
  };
}
export function createMidiInput({navigatorTarget=globalThis.navigator,onNote,onRelease,onChange=()=>{},enabled=()=>true}){
  const supported=typeof navigatorTarget?.requestMIDIAccess==="function";
  const tracker=createMidiNoteTracker({onNote,onRelease});
  let access=null,input=null,pending=false,destroyed=false,generation=0,status=supported?"idle":"unsupported";
  const devices=()=>access?[...access.inputs.values()].filter(port=>port.state==="connected").map(port=>({id:port.id,name:port.name||port.manufacturer||"MIDI"})):[];
  const emit=()=>{if(!destroyed)onChange({supported,status,devices:devices(),selectedId:input?.id||"",pending});};
  const message=event=>{if(!destroyed&&enabled())tracker.handle(event.data);};
  function detach(){
    tracker.releaseAll();
    if(input){
      const old=input;input=null;
      old.removeEventListener("midimessage",message);
      // Do not close implicitly opened ports here: close/open can race when reselecting.
      // The Web MIDI API releases the implicit input when the last handler is removed.
    }
  }
  function select(id){
    if(destroyed||!access)return false;
    const next=access.inputs.get(id);
    if(input===next&&next?.state==="connected")return true;
    detach();
    if(!next||next.state!=="connected"){status=devices().length?"choose":"empty";emit();return false;}
    input=next;input.addEventListener("midimessage",message);
    status="connected";emit();return true;
  }
  function changed(){
    if(input&&input.state!=="connected")detach();
    status=input?"connected":devices().length?"choose":"empty";emit();
  }
  function disconnect(){
    generation++;pending=false;detach();
    access?.removeEventListener("statechange",changed);access=null;
    status=supported?"idle":"unsupported";emit();
  }
  return {
    supported,
    async connect(){
      if(destroyed||!supported||pending)return false;
      if(access){changed();return true;}
      const request=++generation;pending=true;status="requesting";emit();
      try{
        const result=await navigatorTarget.requestMIDIAccess({sysex:false});
        if(destroyed||generation!==request)return false;
        access=result;pending=false;access.addEventListener("statechange",changed);
        const available=devices();
        if(available.length===1)select(available[0].id);else changed();
        return true;
      }catch{
        if(destroyed||generation!==request)return false;
        pending=false;status="denied";emit();return false;
      }
    },
    select,disconnect,releaseAll:()=>tracker.releaseAll(),
    destroy(){if(destroyed)return;destroyed=true;disconnect();}
  };
}
