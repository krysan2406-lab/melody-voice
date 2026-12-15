// Physical keys work regardless of the currently selected input language.
const offsets = new Map([["KeyA",0],["KeyW",1],["KeyS",2],["KeyE",3],["KeyD",4],["KeyF",5],["KeyT",6],["KeyG",7],["KeyY",8],["KeyH",9],["KeyU",10],["KeyJ",11],["KeyK",12]]);
export function pianoShortcutNote(code,octave){
  const offset=offsets.get(code),base=Number(octave);
  if(offset===undefined||!Number.isInteger(base)||base<1||base>7)return null;
  const midi=(base+1)*12+offset;
  return midi<=108?midi:null;
}
function keyCode(event){
  return event.code||("Key"+String(event.key||"").toUpperCase());
}
function editing(event){
  return (event.composedPath?.()||[event.target]).some(el=>el?.matches?.("input,textarea,select,[contenteditable]:not([contenteditable='false']),[role='textbox']"));
}
export function bindPianoKeyboard({target=window,documentTarget=document,enabled,octave,onDown,onUp}){
  const held=new Map(),controller=new AbortController(),options={capture:true,signal:controller.signal};
  const release=()=>{
    for(const midi of held.values())onUp(midi);
    held.clear();
  };
  const down=event=>{
    const code=keyCode(event),midi=pianoShortcutNote(code,octave());
    if(!enabled()||midi===null||event.ctrlKey||event.metaKey||event.altKey||event.isComposing||editing(event))return;
    event.preventDefault();
    if(event.repeat||held.has(code))return;
    held.set(code,midi);onDown(midi);
  };
  const up=event=>{
    const code=keyCode(event);
    if(!held.has(code))return;
    const midi=held.get(code);held.delete(code);event.preventDefault();onUp(midi);
  };
  target.addEventListener("keydown",down,options);
  target.addEventListener("keyup",up,options);
  target.addEventListener("blur",release,{signal:controller.signal});
  documentTarget.addEventListener("visibilitychange",()=>{if(documentTarget.hidden)release();},{signal:controller.signal});
  return {release,destroy(){release();controller.abort();}};
}
