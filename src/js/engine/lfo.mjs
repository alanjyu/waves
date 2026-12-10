import { clampNumber, smooth, audioTime } from './parameters.mjs';

export const DEFAULT_LFO = Object.freeze({ waveform: 'sine', rate: 1, depth: 0, destination: 'filter' });

export function lfoSettings(settings = {}) {
    return {
        waveform: ['sine', 'triangle', 'square', 'sawtooth'].includes(settings.waveform) ? settings.waveform : 'sine',
        rate: clampNumber(settings.rate, 0.1, 20, 1),
        depth: clampNumber(settings.depth, 0, 1, 0),
        destination: settings.destination === 'volume' ? 'volume' : 'filter'
    };
}

// Native audio-rate modulation, independent of the per-oscillator PWM LFOs.
export default class SynthLFO {
    constructor(context, { filter, amplitude } = {}, settings = {}) {
        this.context = context;
        this.filter = filter;
        this.amplitude = amplitude;
        this.baseAmplitude = amplitude?.value ?? 1;
        this.oscillator = context.createOscillator();
        this.bounds = context.createWaveShaper();
        this.bounds.curve = new Float32Array([-1, 1]);
        this.filterDepth = context.createGain();
        this.amplitudeDepth = context.createGain();
        this.filterDepth.gain.value = 0;
        this.amplitudeDepth.gain.value = 0;
        this.oscillator.connect(this.bounds);
        this.bounds.connect(this.filterDepth);
        this.bounds.connect(this.amplitudeDepth);
        if (filter) this.filterDepth.connect(filter);
        if (amplitude) this.amplitudeDepth.connect(amplitude);
        this.setSettings(settings);
        this.oscillator.start();
    }

    setSettings(settings, time = this.context.currentTime) {
        if (this.destroyed) return;
        time = audioTime(this.context, time);
        // Set initial values directly. Cancelling automation at time zero can
        // otherwise restore native defaults before the smoothing target runs.
        const immediate = !this.settings || time === 0;
        const write = (param, value) => {
            if (immediate) param.setValueAtTime(value, time);
            else smooth(param, value, time);
        };
        this.settings = lfoSettings(settings);
        const { waveform, rate, depth, destination } = this.settings;
        this.oscillator.type = waveform;
        write(this.oscillator.frequency, rate);
        // Filter depth spans ±2 octaves; tremolo spans unity down to 1 - Amount.
        write(this.filterDepth.gain, destination === 'filter' ? depth * 2400 : 0);
        const tremolo = destination === 'volume' ? depth : 0;
        write(this.amplitudeDepth.gain, this.baseAmplitude * tremolo / 2);
        if (this.amplitude) write(this.amplitude, this.baseAmplitude * (1 - tremolo / 2));
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.oscillator.stop();
        this.oscillator.disconnect();
        this.bounds.disconnect();
        this.filterDepth.disconnect();
        this.amplitudeDepth.disconnect();
        if (this.amplitude) smooth(this.amplitude, this.baseAmplitude, this.context.currentTime);
    }
}
