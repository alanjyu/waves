/**
 * Oscillator UI Controls - Handles user interface interactions and display updates
 */
import { updateKnobRotation, setupKnobsWithDefaults } from '../knobs.js';

export default class OscillatorUI {
    constructor(settings, onSettingsChange) {
        this.settings = settings;
        this.onSettingsChange = onSettingsChange;
        this.initControls();
        this.setupKnobDefaults();
    }

    setupKnobDefaults() {
        const defaultSettings = this.settings.getDefaultSettings();
        
        const knobConfigs = {
            '#osc1-volume': {
                defaultValue: defaultSettings.osc1.volume,
                onReset: (value) => {
                    this.updateVolumeDisplay('osc1', value);
                    this.settings.updateOsc1Volume(value);
                    this.onSettingsChange();
                }
            },
            '#osc2-volume': {
                defaultValue: defaultSettings.osc2.volume,
                onReset: (value) => {
                    this.updateVolumeDisplay('osc2', value);
                    this.settings.updateOsc2Volume(value);
                    this.onSettingsChange();
                }
            },
            '#osc2-detune': {
                defaultValue: defaultSettings.osc2.detune,
                onReset: (value) => {
                    this.updateDetuneDisplay(value);
                    this.settings.updateOsc2Detune(value);
                    this.onSettingsChange();
                }
            }
        };
        knobConfigs['#osc1-detune'] = { defaultValue: defaultSettings.osc1.detune };
        for (const input of document.querySelectorAll('[data-unison-param]')) {
            knobConfigs[`#${input.id}`] = { defaultValue: defaultSettings[`osc${input.dataset.osc}`][input.dataset.unisonParam] };
        }
        
        for (const input of document.querySelectorAll('[data-pwm-param]')) {
            knobConfigs[`#${input.id}`] = {
                defaultValue: defaultSettings[`osc${input.dataset.osc}`][input.dataset.pwmParam]
            };
        }
        setupKnobsWithDefaults(knobConfigs);
    }

    /**
     * Initialize UI controls and event listeners
     */
    initControls() {
        this.setupWaveformButtons();
        this.setupVolumeControls();
        this.setupDetuneControl();
        this.setupRoutingControls();
        this.setupPWMControls();
        this.setupUnisonControls();
    }

    setupUnisonControls() {
        document.querySelectorAll('[data-unison-param]').forEach(input => {
            input.addEventListener('input', () => {
                this.settings.updateUnison(input.dataset.osc, input.dataset.unisonParam, Number(input.value));
                this.updateUnisonState();
                this.onSettingsChange();
            });
        });
    }

    updateUnisonState() {
        const settings = this.settings.getSettings();
        document.querySelectorAll('[data-unison-param]').forEach(input => {
            const oscillator = settings[`osc${input.dataset.osc}`];
            const parameter = input.dataset.unisonParam;
            input.value = oscillator[parameter];
            const count = parameter === 'unisonVoices';
            const text = count ? `${oscillator[parameter]}×` : `${oscillator[parameter]}c`;
            input.closest('.knob-controller').querySelector('.unison-display').textContent = text;
            input.setAttribute('aria-valuetext', count ? `${oscillator[parameter]} unison layers` : `${oscillator[parameter]} cents`);
            input.disabled = !count && oscillator.unisonVoices === 1;
            input.closest('.knob-controller').classList.toggle('knob-controller--inactive', input.disabled);
            updateKnobRotation(input);
        });
    }

    setupPWMControls() {
        document.querySelectorAll('[data-pwm-param]').forEach(input => {
            input.addEventListener('input', () => {
                this.settings.updatePWM(input.dataset.osc, input.dataset.pwmParam, Number(input.value));
                this.updatePWMDisplay(input);
                this.onSettingsChange();
            });
        });
    }

    updatePWMDisplay(input) {
        const value = Number(input.value);
        const text = input.dataset.pwmParam === 'pwmRate' ? `${value.toFixed(1)}Hz` : `${Math.round(value)}%`;
        input.closest('.knob-controller').querySelector('.pwm-display').textContent = text;
        input.setAttribute('aria-valuetext', text);
        updateKnobRotation(input);
    }

    updatePWMState() {
        const settings = this.settings.getSettings();
        document.querySelectorAll('[data-pwm-panel]').forEach(panel => {
            const enabled = settings[`osc${panel.dataset.pwmPanel}`].waveform === 'square';
            panel.disabled = !enabled;
            panel.hidden = !enabled;
        });
    }

    setupRoutingControls() {
        document.querySelectorAll('[data-osc-route]').forEach(button => {
            button.addEventListener('click', () => {
                this.settings.updateFilterRouting(button.dataset.oscRoute, button.dataset.route === 'filter');
                this.updateRoutingState();
                this.onSettingsChange();
            });
        });
    }

    updateRoutingState() {
        const settings = this.settings.getSettings();
        document.querySelectorAll('[data-osc-route]').forEach(button => {
            const enabled = settings[`osc${button.dataset.oscRoute}`].filterEnabled;
            const selected = (button.dataset.route === 'filter') === enabled;
            button.classList.toggle('selected', selected);
            button.setAttribute('aria-pressed', String(selected));
        });
    }

    /**
     * Setup waveform button controls
     */
    setupWaveformButtons() {
        const waveformButtons = document.querySelectorAll('.waveforms__button');
        
        waveformButtons.forEach(button => {
            button.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                const waveform = e.currentTarget.dataset.waveform;
                const oscNumber = e.currentTarget.dataset.osc;
                
                // Remove selected class from siblings
                const siblings = e.currentTarget.parentNode.querySelectorAll('.waveforms__button');
                siblings.forEach(btn => { btn.classList.remove('selected'); btn.setAttribute('aria-pressed', 'false'); });
                
                // Add selected class to clicked button
                e.currentTarget.classList.add('selected');
                e.currentTarget.setAttribute('aria-pressed', 'true');
                
                // Update settings
                if (oscNumber === '1') {
                    this.settings.updateOsc1Waveform(waveform);
                } else if (oscNumber === '2') {
                    this.settings.updateOsc2Waveform(waveform);
                }
                
                this.updatePWMState();
                this.onSettingsChange();
            });
        });
    }

    /**
     * Setup volume control event listeners
     */
    setupVolumeControls() {
        const osc1Volume = document.getElementById('osc1-volume');
        const osc2Volume = document.getElementById('osc2-volume');

        osc1Volume?.addEventListener('input', (e) => {
            const volume = parseInt(e.target.value);
            this.settings.updateOsc1Volume(volume);
            this.updateVolumeDisplay('osc1', volume);
            updateKnobRotation(e.target);
            this.onSettingsChange();
        });

        osc2Volume?.addEventListener('input', (e) => {
            const volume = parseInt(e.target.value);
            this.settings.updateOsc2Volume(volume);
            this.updateVolumeDisplay('osc2', volume);
            updateKnobRotation(e.target);
            this.onSettingsChange();
        });
    }

    /**
     * Setup detune control event listener
     */
    setupDetuneControl() {
        for (const number of ['1', '2']) {
            document.querySelector(`#osc${number}-detune`)?.addEventListener('input', event => {
                const detune = Number(event.target.value);
                this.settings.updateDetune(number, detune);
                this.updateDetuneDisplay(detune, number);
                updateKnobRotation(event.target);
                this.onSettingsChange();
            });
        }
    }

    updateVolumeDisplay(oscType, volume) {
        const knobId = oscType === 'osc1' ? '#osc1-volume' : '#osc2-volume';
        const knob = document.querySelector(knobId);
        if (knob) {
            const display = knob.parentNode.previousElementSibling;
            if (display) display.textContent = `${volume}%`;
        }
    }

    updateDetuneDisplay(detune, number = '2') {
        const knob = document.querySelector(`#osc${number}-detune`);
        if (knob) {
            const display = knob.parentNode.previousElementSibling;
            if (display) display.textContent = `${detune}c`;
        }
    }

    loadUIState() {
        const currentSettings = this.settings.getSettings();
        this.updateRoutingState();
        this.updatePWMState();
        this.updateUnisonState();
        document.querySelectorAll('[data-pwm-param]').forEach(input => {
            const value = currentSettings[`osc${input.dataset.osc}`][input.dataset.pwmParam];
            input.value = input.dataset.pwmParam === 'pwmRate' ? value : value * 100;
            this.updatePWMDisplay(input);
        });
        
        // Update waveform buttons
        document.querySelectorAll('.waveforms__button[data-osc="1"]').forEach(btn => {
            btn.classList.toggle('selected', btn.dataset.waveform === currentSettings.osc1.waveform);
            btn.setAttribute('aria-pressed', String(btn.dataset.waveform === currentSettings.osc1.waveform));
        });
        
        document.querySelectorAll('.waveforms__button[data-osc="2"]').forEach(btn => {
            btn.classList.toggle('selected', btn.dataset.waveform === currentSettings.osc2.waveform);
            btn.setAttribute('aria-pressed', String(btn.dataset.waveform === currentSettings.osc2.waveform));
        });
        
        // Update sliders and displays
        const osc1Volume = document.getElementById('osc1-volume');
        const osc2Volume = document.getElementById('osc2-volume');
        const osc2Detune = document.getElementById('osc2-detune');
        const osc1Detune = document.getElementById('osc1-detune');
        if (osc1Detune) {
            osc1Detune.value = currentSettings.osc1.detune;
            this.updateDetuneDisplay(currentSettings.osc1.detune, '1');
            updateKnobRotation(osc1Detune);
        }
        
        if (osc1Volume) {
            const volumeValue = Math.round(currentSettings.osc1.volume * 100);
            osc1Volume.value = volumeValue;
            this.updateVolumeDisplay('osc1', volumeValue);
            updateKnobRotation(osc1Volume);
        }
        
        if (osc2Volume) {
            const volumeValue = Math.round(currentSettings.osc2.volume * 100);
            osc2Volume.value = volumeValue;
            this.updateVolumeDisplay('osc2', volumeValue);
            updateKnobRotation(osc2Volume);
        }
        
        if (osc2Detune) {
            osc2Detune.value = currentSettings.osc2.detune;
            this.updateDetuneDisplay(currentSettings.osc2.detune);
            updateKnobRotation(osc2Detune);
        }
    }
}
