// Canonical MIDI pitch conversion shared by the piano UI and audio sampler.
// Standard MIDI scientific pitch notation: MIDI 60 = C4 = 261.6256 Hz.
const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
export function midiNoteName(value) {
  const midi=Number(value);
  if(!Number.isInteger(midi)||midi<0||midi>127)return null;
  return NOTE_NAMES[midi%12]+(Math.floor(midi/12)-1);
}
export function midiNoteFrequency(value) {
  const midi=Number(value);
  if(!Number.isInteger(midi)||midi<0||midi>127)return null;
  return 440*Math.pow(2,(midi-69)/12);
}
export function describeMidiNote(value) {
  const midi=Number(value),note=midiNoteName(midi),frequency=midiNoteFrequency(midi);
  if(!note||frequency===null)return null;
  return {midi,note,frequencyHz:Number(frequency.toFixed(2))};
}
