/**
 * Oscillator Module - Main coordinator for oscillator functionality
 * Manages settings, UI, and audio generation in a modular architecture
 */
import SynthEngine from './engine/synth-engine.mjs';
import OscillatorSettings from './oscillator/osc-settings.js';
import OscillatorUI from './oscillator/osc-ui.js';

export default class Oscillator {
    constructor(audioContext, filterInput, bypassInput) {
        this.audioContext = audioContext;
        
        // Initialize modular components
        this.settings = new OscillatorSettings();
        this.routes = {};
        for (const [name, settings] of Object.entries(this.settings.getSettings())) {
            const input = audioContext.createGain();
            const filtered = audioContext.createGain();
            const bypass = audioContext.createGain();
            filtered.gain.value = settings.filterEnabled ? 1 : 0;
            bypass.gain.value = settings.filterEnabled ? 0 : 1;
            input.connect(filtered);
            input.connect(bypass);
            filtered.connect(filterInput);
            bypass.connect(bypassInput);
            this.routes[name] = { input, filtered, bypass };
        }
        this.engine = new SynthEngine(audioContext, {
            outputs: [this.routes.osc1.input, this.routes.osc2.input]
        });
        
        // Initialize UI with settings change callback
        this.ui = new OscillatorUI(this.settings, () => {
            this.onSettingsChanged();
        });
        
        // Load initial UI state
        this.initialize();
    }

    /**
     * Handle settings changes - update active oscillators
     */
    onSettingsChanged() {
        const { osc1, osc2 } = this.settings.getSettings();
        for (const [name, settings] of Object.entries({ osc1, osc2 })) {
            const { filtered, bypass } = this.routes[name];
            // Crossfade the two paths so routing also works smoothly on held notes.
            for (const [node, value] of [[filtered, settings.filterEnabled ? 1 : 0], [bypass, settings.filterEnabled ? 0 : 1]]) {
                node.gain.cancelScheduledValues(this.audioContext.currentTime);
                node.gain.setTargetAtTime(value, this.audioContext.currentTime, 0.005);
            }
        }
        this.engine.setOscillators(osc1, osc2);
    }

    /**
     * Start playing a note
     */
    noteOn(note, velocity) {
        this.engine.noteOn(note, velocity);
    }

    /**
     * Stop playing a note
     */
    noteOff(note) {
        this.engine.noteOff(note);
    }

    /**
     * Get current oscillator settings
     */
    getSettings() {
        return this.settings.getSettings();
    }

    /**
     * Update oscillator settings programmatically
     */
    updateSettings(newSettings) {
        this.settings.updateSettings(newSettings);
        this.onSettingsChanged();
        this.ui.loadUIState();
    }

    /**
     * Reset oscillator to default settings
     */
    resetToDefaults() {
        this.settings.resetToDefaults();
        this.onSettingsChanged();
        this.ui.loadUIState();
    }

    /**
     * Initialize oscillator - load UI state and apply settings
     */
    initialize() {
        this.ui.loadUIState();
        this.onSettingsChanged();
    }

    /**
     * Get count of currently active oscillators
     */
    getActiveCount() {
        return this.engine.getActiveCount();
    }

    /**
     * Stop all active oscillators
     */
    stopAll() {
        this.engine.stopAll();
    }
}
