# USB-MIDI pilot — classroom-dev
Status: experimental implementation, hardware acceptance pending. No database migration, new external service, MIDI output or firmware access.
 
## Test with Yamaha or another class-compliant USB-MIDI device
1. Connect the instrument to a computer using the appropriate USB-MIDI connection; install the manufacturer driver only if the model requires it.
2. Open the HTTPS Classroom lesson in a current desktop Chrome/Edge. Join as teacher or student, choose any piano preset, expand MIDI and click Koble til MIDI. Grant the browser's MIDI permission. A single device is selected automatically; multiple devices require a choice. Wait for PIANOLYD ER KLAR.
3. Play low/high notes, chords, soft/loud notes and the sustain pedal. Check the virtual keys and octave reveal. Verify that the other participant receives the mixed sampled piano sound plus voice and sees corresponding highlights.
4. Connect the other participant via Safari without MIDI hardware. Confirm audio/visual reception; only the input side needs Web MIDI. Test reversed teacher/student roles.
5. Disconnect USB while holding notes, switch device, hide the piano, change browser tab, reconnect, then leave the lesson. Ensure notes stop, listeners are removed, and the ordinary touch/keyboard piano remains functional.
6. Check latency, clipping/echo and network interruptions on real devices. If the video iframe owns keyboard focus, physical MIDI does not depend on typing focus.
 
## Boundaries
- The first version uses Melody Voice's sampled piano and existing mixed WebRTC audio track; USB-MIDI is note data, not original instrument audio. USB Audio or an external audio interface, independent microphone and instrument gains, original timbre and music-mode verification are a separate stage.
- Input only, requestMIDIAccess({sysex:false}), no MIDI device names/IDs sent over Realtime. Notes are 21–108, velocity 1–127, standard MIDI 1.0 note-on/off and CC64 sustain. Sustain is modeled by deferred note-off (not a detailed damper/half-pedal acoustic model). Unsupported browser does not disable other tools.
- MIDI input is active only while the piano panel is visible and the document is active; release on layout/tab switch, unplug, disconnect or leave. Replug may require reselecting the input.
- Existing per-event client rate limits and peer validation still apply. Existing acknowledged broadcast queue can introduce lag under rapid playing; test real performance before release. The existing sampled sound must finish loading first. Network delay prevents a guarantee of synchronous live duets.
- Automated tests use synthetic MIDI events; they do not prove actual hardware or two-party audio.
