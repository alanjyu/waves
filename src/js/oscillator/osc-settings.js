/**
 * Oscillator Settings Manager - Handles settings persistence and default values
 */
import { synthStorage } from '../storage.js';
import { clampNumber } from '../engine/parameters.mjs';

export default class OscillatorSettings {
    constructor() {
        this.storage = synthStorage;
        this.loadSettings();
    }

    loadSettings() {
        const savedSettings = this.storage.getModuleSettings('oscillator');
        
        this.osc1Settings = {
            waveform: savedSettings.osc1?.waveform || 'sawtooth',
            volume: (savedSettings.osc1?.volume ?? 50) / 100,
            detune: clampNumber(savedSettings.osc1?.detune, -50, 50, 0),
            unisonVoices: Math.round(clampNumber(savedSettings.osc1?.unisonVoices, 1, 8, 1)),
            unisonDetune: clampNumber(savedSettings.osc1?.unisonDetune, 0, 50, 12),
            filterEnabled: savedSettings.osc1?.filterEnabled ?? true,
            pulseWidth: clampNumber(savedSettings.osc1?.pulseWidth, 5, 95, 50) / 100,
            pwmDepth: clampNumber(savedSettings.osc1?.pwmDepth, 0, 100, 0) / 100,
            pwmRate: clampNumber(savedSettings.osc1?.pwmRate, 0.1, 20, 0.8),
            phase: savedSettings.osc1?.phase || 0
        };
        
        this.osc2Settings = {
            waveform: savedSettings.osc2?.waveform || 'sine',
            volume: (savedSettings.osc2?.volume ?? 30) / 100,
            unisonVoices: Math.round(clampNumber(savedSettings.osc2?.unisonVoices, 1, 8, 1)),
            unisonDetune: clampNumber(savedSettings.osc2?.unisonDetune, 0, 50, 12),
            filterEnabled: savedSettings.osc2?.filterEnabled ?? true,
            pulseWidth: clampNumber(savedSettings.osc2?.pulseWidth, 5, 95, 50) / 100,
            pwmDepth: clampNumber(savedSettings.osc2?.pwmDepth, 0, 100, 0) / 100,
            pwmRate: clampNumber(savedSettings.osc2?.pwmRate, 0.1, 20, 0.8),
            detune: savedSettings.osc2?.detune || 0,
            phase: savedSettings.osc2?.phase || 0
        };
    }

    updateOsc1Waveform(waveform) {
        this.osc1Settings.waveform = waveform;
        this.storage.updateSetting('oscillator', 'osc1.waveform', waveform);
    }

    updateOsc2Waveform(waveform) {
        this.osc2Settings.waveform = waveform;
        this.storage.updateSetting('oscillator', 'osc2.waveform', waveform);
    }

    updateOsc1Volume(volume) {
        this.osc1Settings.volume = volume / 100;
        this.storage.updateSetting('oscillator', 'osc1.volume', volume);
    }

    updateOsc2Volume(volume) {
        this.osc2Settings.volume = volume / 100;
        this.storage.updateSetting('oscillator', 'osc2.volume', volume);
    }

    updateOsc2Detune(detune) {
        this.updateDetune('2', detune);
    }

    updateDetune(oscNumber, detune) {
        const oscillator = oscNumber === '1' ? 'osc1' : 'osc2';
        this[`${oscillator}Settings`].detune = clampNumber(detune, -50, 50, 0);
        this.storage.updateSetting('oscillator', `${oscillator}.detune`, this[`${oscillator}Settings`].detune);
    }

    updateUnison(oscNumber, parameter, value) {
        if (!['unisonVoices', 'unisonDetune'].includes(parameter)) return;
        const oscillator = oscNumber === '1' ? 'osc1' : 'osc2';
        const clamped = parameter === 'unisonVoices' ? Math.round(clampNumber(value, 1, 8, 1)) : clampNumber(value, 0, 50, 12);
        this[`${oscillator}Settings`][parameter] = clamped;
        this.storage.updateSetting('oscillator', `${oscillator}.${parameter}`, clamped);
    }

    updateFilterRouting(oscNumber, enabled) {
        const oscillator = oscNumber === '1' ? 'osc1' : 'osc2';
        this[`${oscillator}Settings`].filterEnabled = enabled;
        this.storage.updateSetting('oscillator', `${oscillator}.filterEnabled`, enabled);
    }

    updatePWM(oscNumber, parameter, value) {
        const bounds = { pulseWidth: [5, 95, 50], pwmDepth: [0, 100, 0], pwmRate: [0.1, 20, 0.8] };
        if (!bounds[parameter]) return;
        const oscillator = oscNumber === '1' ? 'osc1' : 'osc2';
        const clamped = clampNumber(value, ...bounds[parameter]);
        this[`${oscillator}Settings`][parameter] = parameter === 'pwmRate' ? clamped : clamped / 100;
        this.storage.updateSetting('oscillator', `${oscillator}.${parameter}`, clamped);
    }

    getSettings() {
        return {
            osc1: { ...this.osc1Settings },
            osc2: { ...this.osc2Settings }
        };
    }

    getOsc1Settings() {
        return { ...this.osc1Settings };
    }

    getOsc2Settings() {
        return { ...this.osc2Settings };
    }

    updateSettings(newSettings) {
        if (newSettings.osc1) {
            Object.assign(this.osc1Settings, newSettings.osc1);
        }
        if (newSettings.osc2) {
            Object.assign(this.osc2Settings, newSettings.osc2);
        }
    }

    resetToDefaults() {
        this.storage.resetModuleToDefaults('oscillator');
        const defaultSettings = this.storage.getDefaultModuleSettings('oscillator');
        
        this.osc1Settings = {
            waveform: defaultSettings.osc1.waveform,
            volume: defaultSettings.osc1.volume / 100,
            detune: defaultSettings.osc1.detune,
            unisonVoices: defaultSettings.osc1.unisonVoices,
            unisonDetune: defaultSettings.osc1.unisonDetune,
            filterEnabled: defaultSettings.osc1.filterEnabled,
            pulseWidth: defaultSettings.osc1.pulseWidth / 100,
            pwmDepth: defaultSettings.osc1.pwmDepth / 100,
            pwmRate: defaultSettings.osc1.pwmRate,
            phase: defaultSettings.osc1.phase
        };
        
        this.osc2Settings = {
            waveform: defaultSettings.osc2.waveform,
            volume: defaultSettings.osc2.volume / 100,
            unisonVoices: defaultSettings.osc2.unisonVoices,
            unisonDetune: defaultSettings.osc2.unisonDetune,
            filterEnabled: defaultSettings.osc2.filterEnabled,
            pulseWidth: defaultSettings.osc2.pulseWidth / 100,
            pwmDepth: defaultSettings.osc2.pwmDepth / 100,
            pwmRate: defaultSettings.osc2.pwmRate,
            detune: defaultSettings.osc2.detune,
            phase: defaultSettings.osc2.phase
        };
    }

    getDefaultSettings() {
        return this.storage.getDefaultModuleSettings('oscillator');
    }
}
