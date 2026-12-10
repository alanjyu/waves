import SynthEngine from '../src/js/engine/synth-engine.mjs';
import { oscillatorSettings, pulseTiming } from '../src/js/engine/parameters.mjs';
import SynthLFO from '../src/js/engine/lfo.mjs';
import FilterEnvelope, { filterEnvelopeSettings } from '../src/js/engine/filter-envelope.mjs';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const rms = samples => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
const duty = samples => samples.reduce((count, value) => count + (value > 0 ? 1 : 0), 0) / samples.length;
const mean = samples => samples.reduce((sum, value) => sum + value, 0) / samples.length;

export async function runSynthAudioChecks(Engine = SynthEngine, OfflineContext = globalThis.OfflineAudioContext) {
    assert(OfflineContext, 'These checks require a browser with OfflineAudioContext.');
    const results = [];
    const quiet = { waveform: 'sine', volume: 0 };
    async function render(osc1, osc2 = quiet, { sampleRate = 48000, duration = 1, velocity = 127, schedule, envelope, polyphony } = {}) {
        const context = new OfflineContext(2, Math.ceil(sampleRate * duration), sampleRate);
        const merger = context.createChannelMerger(2);
        merger.connect(context.destination);
        const engine = new Engine(context, { envelope: envelope || { attack: .002, decay: .001, sustain: 1, release: .02 }, polyphony });
        engine.outputs.forEach((output, index) => output.connect(merger, 0, index));
        engine.setOscillators(osc1, osc2);
        if (schedule) schedule(engine, context);
        else engine.noteOn(69, velocity, 0);
        const buffer = await context.startRendering();
        const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
        assert(channels.every(channel => channel.every(Number.isFinite)), 'Rendered samples remain finite');
        engine.destroy();
        return { channels, slice: (channel, start, end) => channels[channel].slice(Math.floor(start * sampleRate), Math.floor(end * sampleRate)), sampleRate };
    }

    for (const sampleRate of [44100, 48000, 96000]) {
        const widths = [];
        for (const width of [.2, .5, .8]) {
            const audio = await render({ waveform: 'square', volume: 1, pulseWidth: width }, quiet, { sampleRate, duration: .6 });
            const samples = audio.slice(0, .2, .5);
            const measured = duty(samples);
            assert(Math.abs(measured - width) < .025, `Pulse width ${width} at ${sampleRate} Hz: ${measured}`);
            assert(Math.abs(mean(samples)) < .006, 'Pulse output has negligible DC');
            assert(rms(samples) > .15 && Math.max(...samples) < .65, 'Pulse output has a useful bounded level');
            assert(rms(audio.slice(1, .2, .5)) === 0, 'Muted oscillator stays silent');
            widths.push(Number(measured.toFixed(3)));
        }
        results.push({ test: 'Pulse duty and DC', sampleRate, widths });
    }

    const independent = await render(
        { waveform: 'square', volume: 1, pulseWidth: .5, pwmDepth: .8, pwmRate: 2 },
        { waveform: 'square', volume: 1, pulseWidth: .3, pwmDepth: 0, pwmRate: 6 },
        { duration: 1.5 }
    );
    const ranges = [0, 1].map(channel => {
        const values = [];
        for (let time = .2; time < 1.4; time += .02) values.push(duty(independent.slice(channel, time, time + .02)));
        return Math.max(...values) - Math.min(...values);
    });
    assert(ranges[0] > .5 && ranges[1] < .05, 'PWM changes duty over time and remains independent per oscillator');
    results.push({ test: 'Continuous independent PWM', dutyRanges: ranges });

    for (const rate of [2, 6]) {
        const audio = await render({ waveform: 'square', volume: 1, pwmDepth: .8, pwmRate: rate }, quiet, { duration: 2 });
        const values = [];
        for (let time = .4; time < 1.8; time += .01) values.push(duty(audio.slice(0, time, time + .01)));
        let crossings = 0;
        for (let i = 1; i < values.length; i++) if (values[i - 1] < .5 && values[i] >= .5) crossings++;
        assert(Math.abs(crossings - rate * 1.4) < 1.2, `PWM rate follows ${rate} Hz: ${crossings} crossings`);
        results.push({ test: 'PWM rate', rate, crossings });
    }

    const live = await render({ waveform: 'square', volume: 1, pulseWidth: .5 }, quiet, { duration: .7, schedule: engine => {
        engine.noteOn(69, 127);
        engine.setOscillators({ waveform: 'square', volume: 1, pulseWidth: .2 }, quiet, .25);
        engine.noteOff(69, .55);
    } });
    assert(Math.abs(duty(live.slice(0, .1, .2)) - .5) < .025, 'Held note starts at 50% width');
    assert(Math.abs(duty(live.slice(0, .4, .5)) - .2) < .025, 'Width changes on the held note');
    assert(rms(live.slice(0, .6, .68)) < .002, 'Note release becomes silent');
    results.push({ test: 'Live width and release' });

    const loud = await render({ waveform: 'sine', volume: 1 }, quiet, { velocity: 127, duration: .5 });
    const soft = await render({ waveform: 'sine', volume: 1 }, quiet, { velocity: 64, duration: .5 });
    assert(Math.abs(rms(loud.slice(0, .2, .4)) / rms(soft.slice(0, .2, .4)) - 127 / 64) < .02, 'Velocity scales amplitude');

    const earlyRelease = await render({ waveform: 'sine', volume: 1 }, quiet, { duration: .2, envelope: { attack: .05, decay: .08, sustain: .7, release: .03 }, schedule: engine => {
        engine.noteOn(69, 127);
        engine.noteOff(69, .01);
    } });
    assert(Math.max(...earlyRelease.slice(0, .01, .08).map(Math.abs)) < .065, 'Release during attack does not jump to full level');
    results.push({ test: 'Velocity and envelope continuity' });

    const adsr = await render({ waveform: 'sine', volume: 1 }, quiet, {
        duration: 1.1, envelope: { attack: .1, decay: .15, sustain: .25, release: .25 },
        schedule: engine => { engine.noteOn(69, 127); engine.noteOff(69, .6); }
    });
    const peak = rms(adsr.slice(0, .095, .105));
    assert(rms(adsr.slice(0, .07, .09)) > rms(adsr.slice(0, .02, .04)) * 2, 'Attack rises over its configured duration');
    assert(Math.abs(rms(adsr.slice(0, .35, .45)) / peak - .25) < .04, 'Decay settles at the configured sustain level');
    assert(rms(adsr.slice(0, .62, .64)) > rms(adsr.slice(0, .78, .8)) * 2, 'Release falls over its configured duration');
    assert(rms(adsr.slice(0, .95, 1.05)) < .001, 'ADSR release finishes in silence');

    const liveEnvelope = await render({ waveform: 'sine', volume: 1 }, quiet, { duration: 1.1, schedule: engine => {
        engine.noteOn(69, 127);
        engine.setEnvelope({ attack: .002, decay: .001, sustain: .2, release: .3 }, .2);
        engine.noteOff(69, .5);
    } });
    assert(Math.abs(rms(liveEnvelope.slice(0, .35, .45)) / rms(liveEnvelope.slice(0, .08, .12)) - .2) < .025, 'Sustain changes on a held note');
    assert(rms(liveEnvelope.slice(0, .6, .65)) > .01, 'Held note uses the updated release duration');
    assert(rms(liveEnvelope.slice(0, .95, 1.05)) < .001, 'Updated release cleans up');
    const decayEdit = await render({ waveform: 'sine', volume: 1 }, quiet, { duration: .5, envelope: { attack: .05, decay: .2, sustain: .7, release: .1 }, schedule: engine => {
        engine.noteOn(69, 127);
        engine.setEnvelope({ attack: .05, decay: .2, sustain: .2, release: .1 }, .103);
        engine.noteOff(69, .18);
    } });
    const editSamples = decayEdit.slice(0, .095, .11);
    assert(editSamples.every((sample, index) => !index || Math.abs(sample - editSamples[index - 1]) < .025), 'Editing sustain during decay remains continuous');
    results.push({ test: 'ADSR stages, live sustain/release, and edits during decay' });

    async function renderFilterEnvelope(settings, schedule, duration = 1.2) {
        const context = new OfflineContext(1, Math.ceil(48000 * duration), 48000);
        const filter = context.createBiquadFilter();
        const envelope = new FilterEnvelope(context, filter.detune, settings);
        envelope.source.connect(context.destination);
        schedule(envelope);
        const samples = (await context.startRendering()).getChannelData(0);
        assert(samples.every(value => Number.isFinite(value) && value >= -1e-6 && value <= 1.000001), 'Filter envelope stays within its normalized bounds');
        envelope.destroy();
        return { samples, at: time => samples[Math.round(time * 48000)] };
    }
    const filterADSR = await renderFilterEnvelope({ attack: .1, decay: .15, sustain: .25, release: .25 }, envelope => {
        envelope.noteOn(60, 100, 0); envelope.noteOff(60, .6);
    });
    for (const [time, expected] of [[.05, .5], [.1, 1], [.175, .625], [.35, .25], [.725, .125], [.9, 0]]) {
        assert(Math.abs(filterADSR.at(time) - expected) < .002, `Filter ADSR level at ${time}: ${filterADSR.at(time)}`);
    }
    const filterEarlyRelease = await renderFilterEnvelope({ attack: .1, release: .05 }, envelope => {
        envelope.noteOn(60, 100, 0); envelope.noteOff(60, .02);
    });
    assert(Math.abs(filterEarlyRelease.at(.01) - .1) < .002 && Math.abs(filterEarlyRelease.at(.03) - .16) < .002 && filterEarlyRelease.at(.08) === 0, 'Filter release during attack preserves its level and earlier ramp');
    const filterChord = await renderFilterEnvelope({ attack: .1, decay: .1, sustain: .4, release: .2 }, envelope => {
        envelope.noteOn(60, 100, 0); envelope.noteOn(67, 100, .3);
        envelope.noteOff(60, .45); envelope.noteOff(50, .5); envelope.noteOff(67, .7);
    });
    assert(Math.abs(filterChord.at(.3) - .4) < .002 && Math.abs(filterChord.at(.35) - .7) < .002, 'New notes retrigger filter attack from its current level');
    assert(Math.abs(filterChord.at(.6) - .4) < .002 && Math.abs(filterChord.at(.8) - .2) < .002 && filterChord.at(1) === 0, 'Filter release waits for the final held note');
    const filterEdit = await renderFilterEnvelope({ attack: .05, decay: .2, sustain: .7 }, envelope => {
        envelope.noteOn(60, 100, 0);
        envelope.setSettings({ sustain: .2, release: .2 }, .11);
        envelope.noteOff(60, .3);
    });
    assert(Math.abs(filterEdit.at(.1) - .925) < .002 && Math.abs(filterEdit.at(.27) - .2) < .002 && Math.abs(filterEdit.at(.4) - .1) < .002, 'Live filter sustain/release edits retain the preceding decay and update the gate');
    const filterPanic = await renderFilterEnvelope({ attack: .001, decay: .001, sustain: 1 }, envelope => {
        envelope.noteOn(60, 100, 0); envelope.noteOn(60, 100, .05); envelope.noteOn(60, 0, .1);
        assert(envelope.notes.size === 0, 'Retriggering one pitch and velocity-zero release do not leave a filter gate');
        envelope.noteOn(62, 100, .15); envelope.stopAll(.2);
    });
    assert(filterPanic.at(.25) === 0, 'Stop all clears the filter envelope');
    assert(filterEnvelopeSettings({ amount: 999 }).amount === 48 && filterEnvelopeSettings({ amount: -999 }).amount === -48 && filterEnvelopeSettings().amount === 0, 'Filter amount is bipolar, bounded, and neutral by default');
    results.push({ test: 'Independent filter ADSR stages, retrigger, chord gate, live edits, and cleanup' });

    for (const amount of [-24, 0, 24]) {
        const context = new OfflineContext(2, 48000, 48000);
        const merger = context.createChannelMerger(2);
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass'; filter.frequency.value = amount < 0 ? 1000 : 200; filter.Q.value = -3.0103;
        const engine = new Engine(context, { envelope: { attack: .001, decay: .001, sustain: 1, release: .5 } });
        engine.setOscillators({ waveform: 'sine', volume: 1 }, { waveform: 'sine', volume: 1 });
        engine.outputs[0].connect(filter); filter.connect(merger, 0, 0);
        engine.outputs[1].connect(merger, 0, 1); merger.connect(context.destination);
        const envelope = new FilterEnvelope(context, filter.detune, { attack: .1, decay: .2, sustain: 0, release: .2, amount });
        engine.noteOn(69, 127); envelope.noteOn(69, 127);
        const audio = await context.startRendering();
        const ratio = (start, end) => rms(audio.getChannelData(0).slice(start * 48000, end * 48000)) / rms(audio.getChannelData(1).slice(start * 48000, end * 48000));
        const peak = ratio(.09, .11), base = ratio(.5, .55);
        assert(amount > 0 ? peak > base * 3 : amount < 0 ? peak < base * .5 : Math.abs(peak - base) < .002, `Filter amount ${amount} moves the actual cutoff in the expected direction: ${peak}, ${base}`);
        assert(filter.frequency.value === (amount < 0 ? 1000 : 200), 'Filter envelope leaves the base cutoff unchanged');
        const dry = audio.getChannelData(1);
        assert(Math.abs(rms(dry.slice(4800, 7200)) - rms(dry.slice(24000, 26400))) < .002, 'Filter envelope leaves bypass and amplitude sustain unchanged');
        envelope.destroy(); engine.destroy();
        results.push({ test: 'Filter envelope rendered cutoff and independent bypass', amount, peak, base });
    }

    {
        const context = new OfflineContext(2, 48000, 48000);
        const merger = context.createChannelMerger(2);
        const control = context.createConstantSource(); control.offset.value = .0001;
        const gains = [context.createGain(), context.createGain()];
        gains.forEach((gain, index) => { gain.gain.value = 0; control.connect(gain); gain.connect(merger, 0, index); });
        merger.connect(context.destination); control.start();
        const lfos = gains.map(gain => new SynthLFO(context, { filter: gain.gain }, { destination: 'filter', rate: 2, depth: .5 }));
        const envelope = new FilterEnvelope(context, gains[0].gain, { attack: .1, decay: .1, sustain: .5, amount: 12 });
        envelope.noteOn(60, 100, 0); envelope.noteOff(60, .6);
        const audio = await context.startRendering();
        for (const [time, expected] of [[.1, .12], [.4, .06], [.95, 0]]) {
            const index = Math.round(time * 48000);
            assert(Math.abs(audio.getChannelData(0)[index] - audio.getChannelData(1)[index] - expected) < .002, 'Filter envelope and LFO add without replacing each other');
        }
        envelope.destroy(); lfos.forEach(lfo => lfo.destroy());
        results.push({ test: 'Filter envelope combines with the independent filter LFO' });
    }

    for (const destination of ['volume', 'filter']) {
        const context = new OfflineContext(2, 48000 * 1.6, 48000);
        const merger = context.createChannelMerger(2);
        const filter = context.createBiquadFilter();
        filter.type = destination === 'filter' ? 'lowpass' : 'allpass';
        filter.frequency.value = 500;
        filter.Q.value = -3.0103; // Web Audio expresses low-pass Q in dB: Butterworth Q ≈ 0.707.
        const amplitude = context.createGain();
        const engine = new Engine(context, { envelope: { attack: .002, decay: .001, sustain: 1, release: .02 } });
        engine.setOscillators({ waveform: 'sine', volume: 1 }, { waveform: 'sine', volume: 1 });
        engine.outputs[0].connect(filter); filter.connect(amplitude); amplitude.connect(merger, 0, 0);
        engine.outputs[1].connect(merger, 0, 1); merger.connect(context.destination);
        const lfo = new SynthLFO(context, { filter: filter.detune, amplitude: amplitude.gain }, { rate: 2, depth: 1, destination });
        engine.noteOn(69, 127);
        const audio = await context.startRendering();
        const ratios = [];
        for (let time = .25; time < 1.5; time += .02) {
            const start = Math.floor(time * 48000), end = start + 960;
            ratios.push(rms(audio.getChannelData(0).slice(start, end)) / rms(audio.getChannelData(1).slice(start, end)));
        }
        assert(Math.min(...ratios) < .12 && Math.max(...ratios) > .9, `LFO modulates ${destination}`);
        assert(Math.max(...ratios) < 1.1, `LFO ${destination} preserves output headroom: ${Math.max(...ratios)}`);
        assert(filter.frequency.value === 500, 'Filter LFO leaves the cutoff knob value intact');
        const dry = audio.getChannelData(1);
        assert(Math.abs(rms(dry.slice(24000, 30000)) - rms(dry.slice(48000, 54000))) < .002, 'Filter/bypass paths remain independent');
        lfo.destroy(); engine.destroy();
        results.push({ test: `LFO ${destination}`, min: Math.min(...ratios), max: Math.max(...ratios) });
    }

    for (const waveform of ['sine', 'triangle', 'square', 'sawtooth']) {
        const context = new OfflineContext(1, 48000 * .4, 48000);
        const constant = context.createConstantSource();
        const amplitude = context.createGain();
        constant.offset.value = .2; constant.connect(amplitude); amplitude.connect(context.destination); constant.start();
        const lfo = new SynthLFO(context, { amplitude: amplitude.gain }, { waveform, destination: 'volume', rate: 6, depth: .8 });
        const audio = (await context.startRendering()).getChannelData(0);
        assert(audio.every(Number.isFinite) && Math.min(...audio) >= .035 && Math.max(...audio) <= .205, `LFO ${waveform} stays within safe gain bounds`);
        assert(Math.max(...audio) - Math.min(...audio) > .12, `LFO ${waveform} generates modulation`);
        lfo.destroy();
    }
    results.push({ test: 'All four LFO waveforms and gain bounds' });

    {
        const context = new OfflineContext(3, 48000, 48000);
        const merger = context.createChannelMerger(3);
        const control = context.createConstantSource(); control.offset.value = .0001;
        const combined = context.createGain(), reference = context.createGain(), secondReference = context.createGain();
        combined.gain.value = 0; reference.gain.value = 0; secondReference.gain.value = 0;
        control.connect(combined); control.connect(reference); control.connect(secondReference);
        combined.connect(merger, 0, 0); reference.connect(merger, 0, 1); secondReference.connect(merger, 0, 2); merger.connect(context.destination);
        const first = new SynthLFO(context, { filter: combined.gain }, { rate: 1, depth: .5, destination: 'filter' });
        const second = new SynthLFO(context, { filter: combined.gain }, { rate: 3, depth: .5, destination: 'filter' });
        const single = new SynthLFO(context, { filter: reference.gain }, { rate: 1, depth: .5, destination: 'filter' });
        second.filterDepth.connect(secondReference.gain);
        second.setSettings({ rate: 3, depth: 0, destination: 'filter' }, .5);
        control.start();
        const audio = await context.startRendering(), left = audio.getChannelData(0), right = audio.getChannelData(1), secondOnly = audio.getChannelData(2);
        for (const time of [.2, .3, .4]) {
            const index = Math.round(time * 48000);
            assert(Math.abs(left[index] - right[index] - secondOnly[index]) < .001, 'Both filter LFOs add their independent signals without assuming a free-running start phase');
        }
        const modulation = secondOnly.slice(4800, 24000);
        assert(Math.max(...modulation) - Math.min(...modulation) > .15, 'LFO 2 produces its own filter modulation');
        for (const time of [.7, .8, .9]) assert(Math.abs(left[Math.round(time * 48000)] - right[Math.round(time * 48000)]) < .001, 'Disabling LFO 2 leaves LFO 1 intact');
        [first, second, single].forEach(lfo => lfo.destroy());
        results.push({ test: 'Two filter LFOs sum independently and can be disabled separately' });
    }

    {
        const context = new OfflineContext(3, 48000, 48000);
        const merger = context.createChannelMerger(3);
        const source = context.createConstantSource(); source.offset.value = .2;
        const firstGain = context.createGain(), secondGain = context.createGain(), secondReference = context.createGain();
        source.connect(firstGain); firstGain.connect(secondGain); source.connect(secondReference);
        secondGain.connect(merger, 0, 0); firstGain.connect(merger, 0, 1); secondReference.connect(merger, 0, 2); merger.connect(context.destination);
        const first = new SynthLFO(context, { amplitude: firstGain.gain }, { rate: 2, depth: .8, destination: 'volume' });
        const second = new SynthLFO(context, { amplitude: secondGain.gain }, { rate: 3, depth: .6, destination: 'volume' });
        const single = new SynthLFO(context, { amplitude: secondReference.gain }, { rate: 3, depth: .6, destination: 'volume' });
        second.setSettings({ rate: 3, depth: .6, destination: 'filter' }, .5);
        single.setSettings({ rate: 3, depth: .6, destination: 'filter' }, .5);
        source.start();
        const audio = await context.startRendering(), left = audio.getChannelData(0), right = audio.getChannelData(1), secondOnly = audio.getChannelData(2);
        assert(left.every(value => Number.isFinite(value) && value >= -1e-6 && value <= .200001), 'Two volume LFOs remain within the original gain range');
        for (const time of [.2, .3, .4]) {
            const index = Math.round(time * 48000);
            assert(Math.abs(left[index] - right[index] * secondOnly[index] / .2) < .001, 'Volume LFO stages combine without overwriting each other');
        }
        for (const time of [.7, .8, .9]) assert(Math.abs(left[Math.round(time * 48000)] - right[Math.round(time * 48000)]) < .001, 'Moving LFO 2 off volume restores its unity stage while LFO 1 continues');
        first.destroy(); second.destroy(); single.destroy();
        results.push({ test: 'Two volume LFOs combine safely and retain independent destinations' });
    }

    const shapes = await render({ waveform: 'sine', volume: 1 }, quiet, { duration: .9, schedule: engine => {
        engine.noteOn(69, 100);
        engine.setOscillators({ waveform: 'square', volume: 1, pulseWidth: .3 }, quiet, .15);
        engine.setOscillators({ waveform: 'sawtooth', volume: 1 }, quiet, .3);
        engine.setOscillators({ waveform: 'triangle', volume: 1 }, quiet, .45);
        engine.noteOff(69, .65);
    } });
    for (const time of [.05, .2, .35, .5]) assert(rms(shapes.slice(0, time, time + .05)) > .08, 'All four waveform crossfades keep the held note sounding');
    assert(rms(shapes.slice(0, .8, .88)) < .002, 'Waveform changes do not leave stuck sources');
    results.push({ test: 'Live waveform crossfades and cleanup' });

    const magnitude = (samples, frequency, sampleRate) => {
        let real = 0, imaginary = 0;
        for (let i = 0; i < samples.length; i++) {
            const phase = 2 * Math.PI * frequency * i / sampleRate;
            real += samples[i] * Math.cos(phase);
            imaginary -= samples[i] * Math.sin(phase);
        }
        return 2 * Math.hypot(real, imaginary) / samples.length;
    };
    for (const count of [2, 4, 8]) {
        const unison = await render({ waveform: 'sine', volume: 1, unisonVoices: count, unisonDetune: 24 }, { waveform: 'sine', volume: 1 }, { duration: 2.5 });
        const samples = unison.slice(0, .25, 2.25);
        const peaks = [];
        for (let index = 0; index < count; index++) {
            const cents = (index * 2 / (count - 1) - 1) * 24;
            const frequency = 440 * 2 ** (cents / 1200);
            const amplitude = magnitude(samples, frequency, unison.sampleRate);
            assert(amplitude > .3 / count * .65, `Unison ${count} renders layer ${index + 1} at its expected pitch`);
            peaks.push(Number(amplitude.toFixed(4)));
        }
        assert(magnitude(unison.slice(1, .25, 2.25), 440, unison.sampleRate) > .29, 'Other oscillator keeps its independent single-layer pitch');
        assert(samples.every(sample => Math.abs(sample) < .31), 'Unison level compensation prevents a gain increase');
        results.push({ test: 'Unison pitch layers', count, peaks });
    }
    const aligned = await render({ waveform: 'sine', volume: 1, unisonVoices: 8, unisonDetune: 0 }, { waveform: 'sine', volume: 1 }, { duration: .6 });
    assert(Math.abs(rms(aligned.slice(0, .2, .5)) / rms(aligned.slice(1, .2, .5)) - 1) < .01, 'Zero-spread eight-layer unison matches single-layer level');
    const layeredPWM = await render({ waveform: 'square', volume: 1, pulseWidth: .2, unisonVoices: 4, unisonDetune: 0 }, quiet, { duration: .6 });
    assert(Math.abs(duty(layeredPWM.slice(0, .2, .5)) - .2) < .025, 'Unison pulse layers preserve their pulse width');
    const liveUnison = await render({ waveform: 'sine', volume: 1 }, quiet, { duration: 1, schedule: engine => {
        engine.noteOn(69, 127);
        engine.setOscillators({ waveform: 'sine', volume: 1, unisonVoices: 4, unisonDetune: 20 }, quiet, .25);
        engine.setOscillators({ waveform: 'square', volume: 1, pulseWidth: .3, unisonVoices: 8, unisonDetune: 12 }, quiet, .5);
        engine.noteOff(69, .7);
    } });
    for (const time of [.2, .3, .55]) assert(rms(liveUnison.slice(0, time, time + .04)) > .025, 'Held notes continue through layer and waveform changes');
    assert(rms(liveUnison.slice(0, .9, .98)) < .002, 'Every unison layer releases cleanly');
    await render({ waveform: 'square', unisonVoices: 8, unisonDetune: 15 }, { waveform: 'square', unisonVoices: 8, unisonDetune: 15 }, { duration: .3, schedule: engine => {
        for (let note = 40; note < 64; note++) engine.noteOn(note, 100);
        assert(engine.getActiveCount() === 8 && engine.tails.size <= 8, 'The layer budget bounds high-unison chords and tails');
        engine.stopAll(.1);
    } });
    assert(oscillatorSettings({ unisonVoices: 100, unisonDetune: 100 }).unisonVoices === 8 && oscillatorSettings({ unisonDetune: 100 }).unisonDetune === 50, 'Unison settings are bounded');
    results.push({ test: 'Unison gain, PWM, live changes, release, and layer budget' });

    await render({ waveform: 'square', volume: .2, pulseWidth: .05, pwmDepth: 1, pwmRate: 20 }, quiet, { duration: .3, polyphony: 8, schedule: engine => {
        for (let note = 40; note < 72; note++) engine.noteOn(note, 100);
        assert(engine.getActiveCount() === 8 && engine.tails.size <= 8, 'Voice stealing bounds held voices and release tails');
        engine.stopAll(.1);
        assert(engine.getActiveCount() === 0, 'Stop all releases held voices');
    } });
    const silence = await render({ waveform: 'square', volume: 1 }, quiet, { duration: .3, schedule: engine => {
        engine.noteOn(69, 127); engine.noteOn(69, 0, .05);
        assert(engine.getActiveCount() === 0, 'Velocity zero releases its note');
    } });
    assert(rms(silence.slice(0, .2, .28)) < .002, 'Velocity-zero note stops audio');

    for (const width of [-1, .05, .2, .5, .95, 2, NaN]) {
        const settings = oscillatorSettings({ pulseWidth: width, pwmDepth: Infinity, pwmRate: NaN, volume: NaN });
        const timing = pulseTiming({ ...settings, pwmDepth: 1 }, 440);
        assert((timing.delay - timing.depth) * 440 >= .05 - 1e-9 && (timing.delay + timing.depth) * 440 <= .95 + 1e-9, 'PWM width bounds survive extreme input');
    }
    results.push({ test: 'Polyphony, stop all, velocity zero and parameter bounds' });
    return results;
}
