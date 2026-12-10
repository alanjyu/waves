import { envelopeSettings, clampNumber, smooth, audioTime } from './parameters.mjs';

export const DEFAULT_FILTER_ENVELOPE = Object.freeze({
    attack: 0.01, decay: 0.25, sustain: 0.35, release: 0.3, amount: 0
});

export function filterEnvelopeSettings(settings = {}) {
    return {
        ...envelopeSettings({ ...DEFAULT_FILTER_ENVELOPE, ...settings }),
        amount: clampNumber(settings.amount, -48, 48, 0)
    };
}

// Note-gated ADSR for the shared filter. Native automation runs on the audio thread;
// its cents signal adds to the cutoff's detune alongside the independent LFO.
export default class FilterEnvelope {
    constructor(context, destination, settings = {}) {
        this.context = context;
        this.settings = filterEnvelopeSettings(settings);
        this.notes = new Set();
        this.segments = [];
        this.source = context.createConstantSource();
        this.source.offset.value = 0;
        this.amount = context.createGain();
        this.amount.gain.value = this.settings.amount * 100;
        this.source.connect(this.amount);
        this.amount.connect(destination);
        this.source.start();
    }

    levelAt(time) {
        let value = 0;
        for (const segment of this.segments) {
            if (time < segment.start) return value;
            if (time < segment.end) return segment.from + (segment.to - segment.from) * (time - segment.start) / (segment.end - segment.start);
            value = segment.to;
        }
        return value;
    }

    schedule(time, stages) {
        const value = this.levelAt(time);
        const parameter = this.source.offset;
        parameter.cancelScheduledValues(time);
        // A ramp endpoint preserves the part of an interrupted attack/decay
        // before time, including when events are scheduled ahead of playback.
        parameter.linearRampToValueAtTime(value, time);
        this.segments = [];
        let start = time, from = value;
        for (const [end, to] of stages) {
            parameter.linearRampToValueAtTime(to, end);
            this.segments.push({ start, end, from, to });
            start = end;
            from = to;
        }
    }

    noteOn(note, velocity = 100, time = this.context.currentTime) {
        if (this.destroyed || !Number.isInteger(note) || note < 0 || note > 127 || !Number.isFinite(velocity)) return;
        if (velocity <= 0) { this.noteOff(note, time); return; }
        time = audioTime(this.context, time);
        this.notes.add(note);
        this.attackEnd = time + this.settings.attack;
        this.decayEnd = this.attackEnd + this.settings.decay;
        this.schedule(time, [[this.attackEnd, 1], [this.decayEnd, this.settings.sustain]]);
    }

    noteOff(note, time = this.context.currentTime) {
        if (this.destroyed || !this.notes.delete(note) || this.notes.size) return;
        time = audioTime(this.context, time);
        this.schedule(time, [[time + this.settings.release, 0]]);
    }

    setSettings(settings, time = this.context.currentTime) {
        if (this.destroyed) return;
        time = audioTime(this.context, time);
        const previous = this.settings;
        this.settings = filterEnvelopeSettings({ ...previous, ...settings });
        smooth(this.amount.gain, this.settings.amount * 100, time);
        if (this.notes.size && previous.sustain !== this.settings.sustain) {
            const stages = time < this.attackEnd ? [[this.attackEnd, 1]] : [];
            stages.push([Math.max(time + 0.02, this.decayEnd), this.settings.sustain]);
            this.schedule(time, stages);
        }
    }

    stopAll(time = this.context.currentTime) {
        if (this.destroyed) return;
        time = audioTime(this.context, time);
        this.notes.clear();
        this.schedule(time, [[time + 0.015, 0]]);
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.notes.clear();
        this.source.stop();
        this.source.disconnect();
        this.amount.disconnect();
    }
}
