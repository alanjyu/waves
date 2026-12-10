import Display from './display.js';
import Oscillator from './oscillator.js';
import Keyboard from './keyboard.js';
import Effects from './effects.js';
import Filter from './filter.js';
import Modulation from './modulation.js';
import ModulePanels from './module-panels.js';
import SynthThemeSettings from './theme-settings.js';
import SynthTabs from './tabs.js';

export default class Synth {
    constructor() {
        this.setupBackButton();
        this.themeSettings = new SynthThemeSettings(document.querySelector('.synth'));
        window.AudioContext = window.AudioContext || window.webkitAudioContext;
        this.audioContext = new AudioContext({ latencyHint: 'interactive' });
        
        // Audio chain setup
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 256;
        this.masterGain = this.audioContext.createGain();
        this.outputGain = this.audioContext.createGain();
        this.outputGain.gain.setValueAtTime(1, this.audioContext.currentTime);
        
        // Create filter gain node to connect between oscillator and effects
        this.filterGain = this.audioContext.createGain();
        
        // Initialize modules with proper audio chain
        this.display = new Display(this.audioContext, this.analyser);
        this.oscillator = new Oscillator(this.audioContext, this.filterGain, this.masterGain);
        this.filter = new Filter(this.audioContext, this.filterGain, this.masterGain);
        this.modulation = new Modulation(this.audioContext, this.oscillator.engine, this.filter);
        this.masterGain.connect(this.modulation.amplitude);
        this.effects = new Effects(this.audioContext, this.modulation.output, this.outputGain);
        this.keyboard = new Keyboard(
            (note, velocity) => {
                this.ensureOutputEnabled();
                this.oscillator.noteOn(note, velocity);
                this.modulation.filterEnvelope.noteOn(note, velocity);
            },
            (note) => {
                this.oscillator.noteOff(note);
                this.modulation.filterEnvelope.noteOff(note);
            }
        );
        
        // Initialize modules after creation
        this.oscillator.initialize();
        this.effects.initializeKnobRotations();
        
        // Set up init button
        this.setupInitButton();
        
        // Set up stop button
        this.setupStopButton();
        
        // Set up audio context resume on user interaction
        this.setupAudioContextResume();
        
        // Control loud chords after the filtered and bypass signals recombine.
        this.compressor = this.audioContext.createDynamicsCompressor();
        this.compressor.threshold.value = -6;
        this.compressor.knee.value = 6;
        this.compressor.ratio.value = 12;
        this.compressor.attack.value = 0.003;
        this.compressor.release.value = 0.1;
        this.outputGain.connect(this.compressor);
        this.compressor.connect(this.analyser);
        this.analyser.connect(this.audioContext.destination);
        this.modulePanels = new ModulePanels(document.querySelector('.synth'));
        this.tabs = new SynthTabs(document.querySelector('.synth'), this.modulePanels);
    }

    setupBackButton() {
        document.querySelector('[data-synth-back]')?.addEventListener('click', event => {
            if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (window.history.length > 1) {
                event.preventDefault();
                window.history.back();
            }
        });
    }

    ensureOutputEnabled() {
        const now = this.audioContext.currentTime;
        this.outputGain.gain.cancelScheduledValues(now);
        this.outputGain.gain.setValueAtTime(Math.max(this.outputGain.gain.value, 0.001), now);
        this.outputGain.gain.exponentialRampToValueAtTime(1, now + 0.015);
    }

    // Setup audio context resume on user interaction
    setupAudioContextResume() {
        const resumeAudio = async () => {
            if (this.audioContext.state === 'suspended') {
                try {
                    await this.audioContext.resume();
                    console.log('Audio context resumed');
                } catch (error) {
                    console.error('Failed to resume audio context:', error);
                }
            }
        };

        // Resume audio context on any user interaction with the synth
        const synthElement = document.querySelector('.synth');
        if (synthElement) {
            ['click', 'keydown', 'touchstart'].forEach(eventType => {
                synthElement.addEventListener(eventType, resumeAudio, { once: true });
            });
        }

        // Also try to resume when any key is pressed or button clicked
        document.addEventListener('click', resumeAudio, { once: true });
        document.addEventListener('keydown', resumeAudio, { once: true });
    }

    // Setup the init button functionality
    setupInitButton() {
        const initButton = document.getElementById('init-button');
        if (initButton) {
            initButton.addEventListener('click', () => {
                this.resetToDefaults();
            });
        }
    }

    // Setup the stop button functionality
    setupStopButton() {
        const stopButton = document.getElementById('stop-button');
        if (stopButton) {
            stopButton.addEventListener('click', () => {
                this.stopAllSound();
            });
        }
    }

    // Stop all sound and visual feedback
    stopAllSound() {
        const stopButton = document.getElementById('stop-button');
        const now = this.audioContext.currentTime;
        
        // Add visual feedback
        if (stopButton) {
            stopButton.classList.add('pressed');
            setTimeout(() => {
                stopButton.classList.remove('pressed');
            }, 500);
        }
        
        // Stop all oscillators and notes
        this.oscillator.stopAll();
        this.modulation.filterEnvelope.stopAll();
        
        // Reset keyboard state (release visual keys)
        this.keyboard.releaseAllKeys();

        // Panic mute output to kill lingering tails from effects/feedback paths.
        this.outputGain.gain.cancelScheduledValues(now);
        this.outputGain.gain.setValueAtTime(Math.max(this.outputGain.gain.value, 0.001), now);
        this.outputGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);

        // Clear all visual meters immediately.
        this.display.reset();
        
        console.log('All sound stopped');
    }

    // Reset all modules to their default settings
    resetToDefaults() {
        const initButton = document.getElementById('init-button');
        
        // Add visual feedback
        if (initButton) {
            initButton.classList.add('pressed');
            setTimeout(() => {
                initButton.classList.remove('pressed');
            }, 500);
        }
        
        // Reset all modules
        this.oscillator.resetToDefaults();
        this.filter.resetToDefaults();
        this.effects.resetToDefaults();
        this.modulation.resetToDefaults();
        
        // Small delay to show the reset is happening
        setTimeout(() => {
            console.log('Synthesizer reset to default settings');
        }, 100);
    }

    // Public API methods for external access
    
    // Get the audio context (useful for external modules)
    getAudioContext() {
        return this.audioContext;
    }
    
    // Get the current state of all modules
    getState() {
        return {
            oscillator: this.oscillator.getSettings(),
            filter: this.filter.getSettings(),
            effects: this.effects.getEffectsState(),
            ...this.modulation.getState(),
            keyboard: this.keyboard.getKeyMap()
        };
    }
    
    // Set the state of all modules
    setState(state) {
        if (state.envelope || state.filterEnvelope || state.lfo || state.lfo2) this.modulation.setState(state);
        if (state.oscillator) {
            this.oscillator.updateSettings(state.oscillator);
        }
        if (state.filter) {
            this.filter.setSettings(state.filter);
        }
        if (state.effects) {
            this.effects.setEffectsState(state.effects);
        }
        if (state.keyboard) {
            this.keyboard.setKeyMap(state.keyboard);
        }
    }
    
    // Resume audio context if suspended (for user interaction requirement)
    resume() {
        if (this.audioContext.state === 'suspended') {
            return this.audioContext.resume();
        }
        return Promise.resolve();
    }
}
