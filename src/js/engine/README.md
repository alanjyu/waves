# Synth engine

`synth-engine.mjs` is a standalone JavaScript ES module using native Web Audio
nodes. It has no UI, storage, framework, package, or audio download dependencies.
It accepts `AudioContext` and `OfflineAudioContext`.

```js
import SynthEngine from './synth-engine.mjs';

const context = new AudioContext({ latencyHint: 'interactive' });
const engine = new SynthEngine(context, {
  outputs: [context.destination, context.destination],
  polyphony: 16,
  envelope: { attack: 0.006, decay: 0.08, sustain: 0.85, release: 0.14 }
});

engine.setOscillators(
  { waveform: 'square', volume: 0.5, pulseWidth: 0.5, pwmDepth: 0.6, pwmRate: 0.8 },
  { waveform: 'square', volume: 0.3, detune: 7, pulseWidth: 0.4, pwmDepth: 0.3, pwmRate: 1.2 }
);

// Run from a user gesture. Times are AudioContext times in seconds.
await context.resume();
engine.noteOn(60, 100);
engine.noteOff(60, context.currentTime + 1);
// engine.stopAll();  // Short release for every voice, including release tails.
// engine.destroy();  // Stop sources and disconnect owned nodes; keep the context.
```

The two `outputs` are independent oscillator buses. The page sends each bus to
its own Filter/Bypass crossfade before combining them at the effects and master
compressor. A standalone host should provide its own master gain or compressor
for loud chords; the engine does not limit its separate outputs.

Waveforms are `sine`, `square` (variable pulse), `sawtooth`, and `triangle`.
Volume and PWM amount use 0–1, pulse width uses 0.05–0.95, rate uses 0.1–20 Hz,
and detune uses cents. Each oscillator also accepts `unisonVoices` (1–8, default 1)
and `unisonDetune` (0–50 cents, default 12). Layers are spaced symmetrically around
Detune; Spread is the maximum offset in either direction. Their gains sum to
unity, so zero-spread unison matches the single-layer level. Layer-count changes
crossfade over 12 ms; Spread changes are smoothed on held notes. Each pulse layer
computes PWM timing from its own detuned frequency.

Held notes share a budget of 128 oscillator layers. Maximum held-note polyphony
is the smaller of the configured voice count and `floor(128 / (osc1 layers +
osc2 layers))`, with short voice-stealing releases. Two eight-layer oscillators
allow eight held notes. Release tails are temporary and do not allocate new
layers when settings change.

MIDI notes use 0–127 and velocities use 0–127; velocity
zero releases the note. Missing oscillator properties receive defaults.
`setEnvelope()` sets attack/decay for subsequent notes and updates sustain/release
on held notes. Sustain edits crossfade to the new level. `getActiveCount()` counts held
voices, excluding release tails. Retriggering a pitch releases its older voice;
exceeding the voice limit gives the oldest held voice a short release.

Pulse generation subtracts a direct sawtooth from a delayed copy of the same
native oscillator. A separate native sine LFO per oscillator modulates the
delay's audio-rate parameter. This produces continuous PWM without JavaScript
audio callbacks or animation timers. Amount is the fraction of the available
margin around Width, keeping the duty cycle within 5–95%. A 5 Hz high-pass on
each output removes DC. Changes to volume, pitch, width, amount, and rate are
smoothed; waveform changes crossfade over 12 ms.

The browser must support Web Audio, Pointer Events for the page's drag controls,
and JavaScript modules. The engine uses `cancelAndHoldAtTime()` when available
and otherwise holds the current parameter value before a waveform crossfade.
It works with native modules and the project's Parcel build.

To run the rendered audio checks, serve the repository root over HTTP and open
`/tests/synth-engine.html`. They render the actual engine with
`OfflineAudioContext`, checking duty cycle and DC at 44.1, 48, and 96 kHz,
independent PWM amount/rate, live width changes, envelopes, velocity, and voice
limits. The test page reports failures without playing sound.

The page exposes the amplitude ADSR in its own panel. Attack, Decay, and Release
use logarithmic knob travel with time readouts; Sustain is a percentage. The
curve updates with the patch. These settings and the general LFO are saved and
restored with the other synth controls, and Init restores their defaults.

The OSC 1, OSC 2, Filter, Volume envelope, Filter envelope, LFO 1, LFO 2, and effect slot headers toggle their control panels.
The Modules toolbar collapses or expands the modules in the current tab. Panel visibility
does not mute or bypass sound. The layout is stored separately under
`synthModuleLayout`; Init resets the patch while preserving this view preference.
Panels slide and fade over 280 ms, reversing from their current size when
toggled again. Closing controls become inert immediately and are hidden when
the transition ends. Reduced motion skips the animation, and saved layouts
restore immediately on load.

The control surface is grouped into Osc & Filters, Envelopes, LFOs, and Effects
tabs. Arrow keys and Home/End navigate the tab strip. Switching tabs preserves
the patch and held notes; the keyboard and displays remain available. The active
tab saves separately as `synthActiveTab`, and Init preserves this view preference.
Effects provides two serial slots with Reverb, Chorus, Delay, or Bypass. Slot
types and parameter values save with the patch; Init bypasses both slots.
Serve `/tests/synth-effects.html` for native offline checks of bypass
levels, serial routing, delay feedback, chorus modulation, reverb tails, saved
parameters, and effect source cleanup.

Oscillator controls use a horizontal waveform strip and one row of Volume,
Detune, Layers, and Spread knobs. PWM controls appear only for Pulse. Spread is
inactive for a single layer. Each oscillator's unison settings save with the
patch. Envelope, LFO, and filter panels use compact spacing and touch controls.

`lfo.mjs` exports `SynthLFO`, a reusable general LFO accepting optional `filter`
and `amplitude` AudioParams. Pass a BiquadFilter's `detune` for `filter` and an
amplitude GainNode's `gain` for `amplitude`. `setSettings()` accepts `waveform`
(`sine`, `triangle`, `square`, `sawtooth`), `rate` (0.1–20 Hz), `depth` (0–1),
and `destination` (`filter` or `volume`). Filter amount spans up to ±2 octaves;
tremolo attenuates from the original level down to `1 - depth` of that level.
A bounded waveform prevents gain overshoot. Amount zero disables modulation.
It runs independently of the two oscillator PWM LFOs. `destroy()` disconnects
the modulation source and restores the original amplitude level.

The LFOs tab provides two independent general LFOs. Each has its own waveform,
rate, amount, destination, preview, and collapse state. Filter offsets add at the
shared cutoff, including the filter envelope. Volume modulation uses separate
gain stages in series, so both tremolos can run together within the original
gain range. Saved `lfo` settings remain LFO 1; `lfo2` saves LFO 2 separately and
defaults to zero amount, preserving older patches. Init resets both LFOs.

```js
import SynthLFO from './lfo.mjs';
// Connect these params from your host's existing output chain.
const lfo = new SynthLFO(context, {
  filter: filterNode.detune,
  amplitude: amplitudeNode.gain
}, { waveform: 'triangle', rate: 2, depth: 0.5, destination: 'filter' });
```

The audio checks also verify each ADSR stage, held-note sustain/release edits,
filter and volume LFO modulation, independent bypass, and all LFO waveforms.

`filter-envelope.mjs` exports a separate `FilterEnvelope(context, filter.detune,
settings)` for the shared filter. Its Attack, Decay, Sustain, and Release are
independent of the volume ADSR. `amount` is bipolar (-48 to +48 semitones), with
zero leaving existing patches unchanged. It adds a native audio-rate control
signal to cutoff detune, so the cutoff knob and filter LFO remain independent.
Call `noteOn(note, velocity)` and `noteOff(note)` alongside the audio engine.
Each new note retriggers from the current envelope level; only the final held
note's release starts the release stage. It therefore shapes the shared filter
for the whole chord. Oscillators routed to Bypass remain unaffected. Attack and
Decay edits apply on the next trigger; Sustain, Amount, and the next Release
can be edited while playing. `stopAll()` clears the gate and quickly returns to
zero; `destroy()` stops and disconnects the control source. Filter envelope
settings save under `filterEnvelope`, and Init restores the zero-amount default.

API references: [Web Audio](https://www.w3.org/TR/webaudio-1.1/),
[DelayNode](https://www.w3.org/TR/webaudio-1.1/#DelayNode),
[DynamicsCompressorNode](https://www.w3.org/TR/webaudio-1.1/#DynamicsCompressorNode).
