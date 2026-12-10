import { frequencyForNote, pulseTiming, unisonPosition, smooth, hold } from './parameters.mjs';

// A native oscillator source, with a phase-shifted saw pair for variable pulses.
// The LFO modulates DelayNode.delayTime on the audio thread, independent of UI frames.
class VoiceOscillator {
    constructor(context, note, settings, lfo, output, time) {
        this.context = context;
        this.note = note;
        this.lfo = lfo;
        this.level = context.createGain();
        this.level.gain.value = settings.volume;
        this.level.connect(output);
        this.sources = new Set();
        this.stopTime = Infinity;
        this.layers = Array.from({ length: settings.unisonVoices }, (_, index) => this.createSource(settings, time, index));
    }

    createSource(settings, time, index) {
        const context = this.context;
        const oscillator = context.createOscillator();
        const mix = context.createGain();
        const position = unisonPosition(index, settings.unisonVoices);
        const frequency = frequencyForNote(this.note, settings.detune + position * settings.unisonDetune, context.sampleRate);
        const source = { oscillator, mix, position, waveform: settings.waveform, nodes: [oscillator, mix], stopTime: Infinity };
        oscillator.frequency.value = frequency;
        mix.gain.value = 1 / settings.unisonVoices;
        mix.connect(this.level);

        if (settings.waveform === 'square') {
            oscillator.type = 'sawtooth';
            const delay = context.createDelay(0.2);
            const invert = context.createGain();
            const modulation = context.createGain();
            const timing = pulseTiming(settings, frequency);
            invert.gain.value = -1;
            delay.delayTime.value = timing.delay;
            modulation.gain.value = timing.depth;
            oscillator.connect(invert);
            invert.connect(mix);
            oscillator.connect(delay);
            delay.connect(mix);
            this.lfo.connect(modulation);
            modulation.connect(delay.delayTime);
            Object.assign(source, { delay, modulation });
            source.nodes.push(delay, invert, modulation);
        } else {
            oscillator.type = settings.waveform;
            oscillator.connect(mix);
        }

        oscillator.addEventListener('ended', () => this.disconnectSource(source), { once: true });
        this.sources.add(source);
        oscillator.start(time);
        return source;
    }

    update(settings, time) {
        if (time >= this.stopTime) return;
        smooth(this.level.gain, settings.volume, time);
        if (settings.waveform !== this.layers[0].waveform || settings.unisonVoices !== this.layers.length) {
            const previous = this.layers;
            this.layers = Array.from({ length: settings.unisonVoices }, (_, index) => this.createSource(settings, time, index));
            for (const layer of this.layers) {
                layer.mix.gain.setValueAtTime(0, time);
                layer.mix.gain.linearRampToValueAtTime(1 / settings.unisonVoices, time + 0.012);
            }
            for (const layer of previous) {
                hold(layer.mix.gain, time);
                layer.mix.gain.linearRampToValueAtTime(0, time + 0.012);
                layer.oscillator.stop(time + 0.014);
                layer.stopTime = time + 0.014;
            }
        }
        for (const layer of this.layers) {
            const frequency = frequencyForNote(this.note, settings.detune + layer.position * settings.unisonDetune, this.context.sampleRate);
            smooth(layer.oscillator.frequency, frequency, time);
            if (layer.delay) {
                const timing = pulseTiming(settings, frequency);
                smooth(layer.delay.delayTime, timing.delay, time);
                smooth(layer.modulation.gain, timing.depth, time);
            }
        }
    }

    stop(time) {
        this.stopTime = Math.min(this.stopTime, time);
        for (const source of this.sources) {
            if (time < source.stopTime) {
                source.oscillator.stop(time);
                source.stopTime = time;
            }
        }
    }

    disconnectSource(source) {
        if (!this.sources.delete(source)) return;
        if (source.modulation) this.lfo.disconnect(source.modulation);
        for (const node of source.nodes) node.disconnect();
        if (this.sources.size === 0) this.level.disconnect();
    }

    destroy() {
        this.stop(this.context.currentTime);
        for (const source of this.sources) this.disconnectSource(source);
        this.level.disconnect();
    }
}

export default class SynthVoice {
    constructor(context, note, velocity, settings, lfos, outputs, envelope, time, onEnded) {
        this.context = context;
        this.note = note;
        this.released = false;
        this.envelope = { ...envelope };
        this.startedAt = time;
        this.peak = velocity / 127 * 0.3;
        this.gains = outputs.map(output => {
            const gain = context.createGain();
            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(this.peak, time + envelope.attack);
            gain.gain.linearRampToValueAtTime(this.peak * envelope.sustain, time + envelope.attack + envelope.decay);
            gain.connect(output);
            return gain;
        });
        this.oscillators = settings.map((setting, index) => new VoiceOscillator(context, note, setting, lfos[index], this.gains[index], time));
        // A silent clock source provides audio-time cleanup, including offline renders.
        this.clock = context.createConstantSource();
        this.clock.offset.value = 0;
        this.clock.connect(this.gains[0]);
        this.clock.addEventListener('ended', () => {
            this.destroy();
            onEnded(this);
        }, { once: true });
        this.clock.start(time);
    }

    update(settings, time) {
        if (this.released) return;
        this.oscillators.forEach((oscillator, index) => oscillator.update(settings[index], time));
    }

    setEnvelope(settings, time) {
        if (this.released) return;
        this.envelope.release = settings.release;
        if (settings.sustain === this.envelope.sustain) return;
        const from = this.levelAt(time);
        const attackEnd = this.startedAt + this.envelope.attack;
        const decayEnd = attackEnd + this.envelope.decay;
        this.envelope.sustain = settings.sustain;
        const target = this.peak * settings.sustain;
        if (time < attackEnd) {
            for (const gain of this.gains) {
                gain.gain.cancelScheduledValues(attackEnd + 1e-7);
                gain.gain.linearRampToValueAtTime(target, decayEnd);
            }
        } else {
            this.sustainChange = { start: time, end: time < decayEnd ? decayEnd : Infinity, from, target };
            for (const gain of this.gains) {
                gain.gain.cancelScheduledValues(time);
                if (time < decayEnd) {
                    gain.gain.linearRampToValueAtTime(from, time);
                    gain.gain.linearRampToValueAtTime(target, decayEnd);
                } else {
                    gain.gain.setValueAtTime(from, time);
                    gain.gain.setTargetAtTime(target, time, 0.008);
                }
            }
        }
    }

    levelAt(time) {
        if (this.released) return this.releaseLevel * Math.max(0, 1 - (time - this.releasedAt) / this.releaseDuration);
        if (this.sustainChange && time >= this.sustainChange.start) {
            const { start, end, from, target } = this.sustainChange;
            if (end === Infinity) return target + (from - target) * Math.exp(-(time - start) / 0.008);
            if (time < end) return from + (target - from) * (time - start) / (end - start);
        }
        const elapsed = Math.max(0, time - this.startedAt);
        const { attack, decay, sustain } = this.envelope;
        if (elapsed < attack) return this.peak * elapsed / attack;
        if (elapsed < attack + decay) return this.peak * (1 - (1 - sustain) * (elapsed - attack) / decay);
        return this.peak * sustain;
    }

    release(time, duration = this.envelope.release, force = false) {
        if (this.released && !force) return;
        const level = this.levelAt(time);
        const ramping = this.released || time < this.startedAt + this.envelope.attack + this.envelope.decay;
        this.released = true;
        this.releasedAt = time;
        this.releaseLevel = level;
        this.releaseDuration = duration;
        for (const gain of this.gains) {
            // Retain the exact envelope level when releasing during attack or decay.
            gain.gain.cancelScheduledValues(time);
            if (ramping) gain.gain.linearRampToValueAtTime(level, time);
            else gain.gain.setValueAtTime(level, time);
            gain.gain.linearRampToValueAtTime(0, time + duration);
        }
        this.oscillators.forEach(oscillator => oscillator.stop(time + duration + 0.002));
        this.clock.stop(time + duration + 0.004);
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.oscillators.forEach(oscillator => oscillator.destroy());
        this.clock.stop(this.context.currentTime);
        this.clock.disconnect();
        this.gains.forEach(gain => gain.disconnect());
    }
}
