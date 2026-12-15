import test from "node:test";
import assert from "node:assert/strict";
import {pianoShortcutNote} from "../classroom/assets/js/core/piano-keyboard.js";
test("piano physical keyboard maps a chromatic octave",()=>{
  const keys=["KeyA","KeyW","KeyS","KeyE","KeyD","KeyF","KeyT","KeyG","KeyY","KeyH","KeyU","KeyJ","KeyK"];
  assert.deepEqual(keys.map(k=>pianoShortcutNote(k,4)),Array.from({length:13},(_,i)=>60+i));
  assert.equal(pianoShortcutNote("KeyA",1),24);
  assert.equal(pianoShortcutNote("KeyK",7),108);
  assert.equal(pianoShortcutNote("KeyZ",4),null);
  assert.equal(pianoShortcutNote("KeyA",9),null);
});
