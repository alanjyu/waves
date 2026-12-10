import SynthVoice from './voice.mjs';
import { oscillatorSettings, envelopeSettings, clampNumber, smooth, audioTime } from './parameters.mjs';

// Standalone ES module: accepts an AudioContext or OfflineAudioContext and two outputs.
export default class SynthEngine {
    constructor(context, { outputs = [], polyphony = 16, envelope = {} } = {}) {
        this.context = context;
        this.polyphony = Math.round(clampNumber(polyphony, 1, 32, 16));
        this.layerBudget = 128;
        this.settings = [oscillatorSettings(), oscillatorSettings({ waveform: 'sine', volume: 0.3 })];
        this.voices = new Map();
        this.tails = new Set();
        this.destroyed = false;
        this.setEnvelope(envelope);
        this.outputs = [context.createGain(), context.createGain()];
        this.inputs = this.outputs.map((output, index) => {
            const input = context.createBiquadFilter();
            input.type = 'highpass';
            input.frequency.value = 5;
            input.Q.value = 0.707;
            input.connect(output);
            if (outputs[index]) output.connect(outputs[index]);
            return input;
        });
        this.lfos = this.settings.map(settings => {
            const lfo = context.createOscillator();
            lfo.type = 'sine';
            lfo.frequency.value = settings.pwmRate;
            lfo.start();
            return lfo;
        });
    }

    setEnvelope(settings = {}, time = this.context.currentTime) {
        this.envelope = envelopeSettings(settings);
        time = audioTime(this.context, time);
        for (const voice of this.voices.values()) voice.setEnvelope(this.envelope, time);
    }

    setOscillators(osc1, osc2, time = this.context.currentTime) {
        if (this.destroyed) return;
        time = audioTime(this.context, time);
        this.settings = [oscillatorSettings(osc1), oscillatorSettings(osc2)];
        this.lfos.forEach((lfo, index) => smooth(lfo.frequency, this.settings[index].pwmRate, time));
        while (this.voices.size > this.voiceLimit()) this.noteOff(this.voices.keys().next().value, time, 0.008);
        for (const voice of this.voices.values()) voice.update(this.settings, time);
    }

    voiceLimit() {
        const layers = this.settings[0].unisonVoices + this.settings[1].unisonVoices;
        return Math.max(1, Math.min(this.polyphony, Math.floor(this.layerBudget / layers)));
    }

    noteOn(note, velocity = 100, time = this.context.currentTime) {
        if (this.destroyed || !Number.isInteger(note) || note < 0 || note > 127 || !Number.isFinite(velocity)) return;
        if (velocity <= 0) { this.noteOff(note, time); return; }
        if (this.context.state === 'suspended' && this.context.resume && this.context.startRendering === undefined) this.context.resume();
        time = audioTime(this.context, time);
        this.noteOff(note, time);
        if (this.voices.size >= this.voiceLimit()) this.noteOff(this.voices.keys().next().value, time, 0.008);
        // Bound release tails even under rapid retriggering.
        while (this.tails.size >= this.voiceLimit()) {
            const tail = this.tails.values().next().value;
            tail.destroy();
            this.tails.delete(tail);
        }
        const voice = new SynthVoice(this.context, note, Math.min(127, velocity), this.settings, this.lfos, this.inputs, this.envelope, time, ended => {
            this.tails.delete(ended);
            if (this.voices.get(ended.note) === ended) this.voices.delete(ended.note);
        });
        this.voices.set(note, voice);
    }

    noteOff(note, time = this.context.currentTime, release) {
        const voice = this.voices.get(note);
        if (!voice) return;
        voice.release(audioTime(this.context, time), release === undefined ? undefined : clampNumber(release, .005, 10, .14));
        this.voices.delete(note);
        this.tails.add(voice);
    }

    getActiveCount() { return this.voices.size; }

    stopAll(time = this.context.currentTime) {
        time = audioTime(this.context, time);
        for (const note of this.voices.keys()) this.noteOff(note, time, 0.015);
        for (const voice of this.tails) voice.release(time, 0.015, true);
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        for (const voice of [...this.voices.values(), ...this.tails]) voice.destroy();
        this.voices.clear();
        this.tails.clear();
        this.lfos.forEach(lfo => { lfo.stop(); lfo.disconnect(); });
        this.inputs.forEach(input => input.disconnect());
        this.outputs.forEach(output => output.disconnect());
    }
}
