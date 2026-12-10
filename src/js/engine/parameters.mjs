export const DEFAULT_OSCILLATOR = Object.freeze({
    waveform: 'sawtooth', volume: 0.5, detune: 0,
    pulseWidth: 0.5, pwmDepth: 0, pwmRate: 0.8,
    unisonVoices: 1, unisonDetune: 12
});

export const DEFAULT_ENVELOPE = Object.freeze({ attack: 0.006, decay: 0.08, sustain: 0.85, release: 0.14 });

export function envelopeSettings(settings = {}) {
    return {
        attack: clampNumber(settings.attack, 0.001, 5, DEFAULT_ENVELOPE.attack),
        decay: clampNumber(settings.decay, 0.001, 5, DEFAULT_ENVELOPE.decay),
        sustain: clampNumber(settings.sustain, 0, 1, DEFAULT_ENVELOPE.sustain),
        release: clampNumber(settings.release, 0.005, 10, DEFAULT_ENVELOPE.release)
    };
}

export function clampNumber(value, min, max, fallback) {
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function oscillatorSettings(settings = {}) {
    return {
        waveform: ['sine', 'square', 'sawtooth', 'triangle'].includes(settings.waveform)
            ? settings.waveform : DEFAULT_OSCILLATOR.waveform,
        volume: clampNumber(settings.volume, 0, 1, DEFAULT_OSCILLATOR.volume),
        detune: clampNumber(settings.detune, -1200, 1200, 0),
        pulseWidth: clampNumber(settings.pulseWidth, 0.05, 0.95, 0.5),
        pwmDepth: clampNumber(settings.pwmDepth, 0, 1, 0),
        pwmRate: clampNumber(settings.pwmRate, 0.1, 20, 0.8),
        unisonVoices: Math.round(clampNumber(settings.unisonVoices, 1, 8, 1)),
        unisonDetune: clampNumber(settings.unisonDetune, 0, 50, 12)
    };
}

export function unisonPosition(index, count) {
    return count > 1 ? index * 2 / (count - 1) - 1 : 0;
}

export function frequencyForNote(note, detune, sampleRate) {
    return Math.min(sampleRate * 0.45, 440 * 2 ** ((note - 69) / 12 + detune / 1200));
}

export function pulseTiming(settings, frequency) {
    // Amount uses the available margin so the duty cycle always stays at 5–95%.
    const margin = Math.max(0, Math.min(settings.pulseWidth - 0.05, 0.95 - settings.pulseWidth));
    return { delay: settings.pulseWidth / frequency, depth: margin * settings.pwmDepth / frequency };
}

export function smooth(param, value, time, constant = 0.008) {
    param.cancelScheduledValues(time);
    param.setTargetAtTime(value, time, constant);
}

export function hold(param, time) {
    if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(time);
    } else {
        const value = param.value;
        param.cancelScheduledValues(time);
        param.setValueAtTime(value, time);
    }
}

export function audioTime(context, time) {
    return Number.isFinite(time) ? Math.max(context.currentTime, time) : context.currentTime;
}
