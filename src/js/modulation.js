import SynthLFO, { lfoSettings } from './engine/lfo.mjs';
import FilterEnvelope from './engine/filter-envelope.mjs';
import { envelopeSettings } from './engine/parameters.mjs';
import { setupKnobsWithDefaults, updateKnobRotation } from './knobs.js';
import { synthStorage } from './storage.js';

const formatTime = value => value < 1 ? `${Math.round(value * 1000)}ms` : `${value.toFixed(2)}s`;

export default class Modulation {
    constructor(context, engine, filter) {
        this.engine = engine;
        this.filter = filter;
        this.envelope = envelopeSettings(synthStorage.getModuleSettings('envelope'));
        this.filterEnvelope = new FilterEnvelope(context, filter.filterNode.detune, synthStorage.getModuleSettings('filterEnvelope'));
        this.amplitude = context.createGain();
        this.output = context.createGain();
        this.amplitude.connect(this.output);
        this.lfoSettings = {};
        this.lfos = {};
        for (const [name, gain] of [['lfo', this.amplitude], ['lfo2', this.output]]) {
            this.lfoSettings[name] = lfoSettings(synthStorage.getModuleSettings(name));
            // Independent tremolo stages multiply safely; filter offsets add.
            this.lfos[name] = new SynthLFO(context, { filter: filter.filterNode.detune, amplitude: gain.gain }, this.lfoSettings[name]);
        }
        this.engine.setEnvelope(this.envelope);
        this.setupControls();
        this.render();
    }

    setupControls() {
        const knobs = {};
        const envelopeDefaults = synthStorage.getDefaultModuleSettings('envelope');
        const filterEnvelopeDefaults = synthStorage.getDefaultModuleSettings('filterEnvelope');
        document.querySelectorAll('[data-envelope-param]').forEach(input => {
            const parameter = input.dataset.envelopeParam;
            input.addEventListener('input', () => {
                const value = Number(input.value) / (parameter === 'sustain' ? 100 : 1);
                this.setState({ envelope: { [parameter]: value } });
            });
            knobs[`#${input.id}`] = { defaultValue: envelopeDefaults[parameter] * (parameter === 'sustain' ? 100 : 1) };
        });
        document.querySelectorAll('[data-lfo-param]').forEach(input => {
            const name = input.closest('[data-lfo]').dataset.lfo;
            const parameter = input.dataset.lfoParam;
            input.addEventListener('input', () => {
                const value = Number(input.value) / (parameter === 'depth' ? 100 : 1);
                this.setState({ [name]: { [parameter]: value } });
            });
            const lfoDefaults = synthStorage.getDefaultModuleSettings(name);
            knobs[`#${input.id}`] = { defaultValue: lfoDefaults[parameter] * (parameter === 'depth' ? 100 : 1) };
        });
        document.querySelectorAll('[data-filter-envelope-param]').forEach(input => {
            const parameter = input.dataset.filterEnvelopeParam;
            input.addEventListener('input', () => {
                const value = Number(input.value) / (parameter === 'sustain' ? 100 : 1);
                this.setState({ filterEnvelope: { [parameter]: value } });
            });
            knobs[`#${input.id}`] = { defaultValue: filterEnvelopeDefaults[parameter] * (parameter === 'sustain' ? 100 : 1) };
        });
        document.querySelectorAll('[data-lfo-waveform]').forEach(button => {
            const name = button.closest('[data-lfo]').dataset.lfo;
            button.addEventListener('click', () => this.setState({ [name]: { waveform: button.dataset.lfoWaveform } }));
        });
        document.querySelectorAll('[data-lfo-destination]').forEach(button => {
            const name = button.closest('[data-lfo]').dataset.lfo;
            button.addEventListener('click', () => this.setState({ [name]: { destination: button.dataset.lfoDestination } }));
        });
        document.querySelectorAll('.filter-types__button').forEach(button => {
            button.addEventListener('click', () => this.render());
        });
        setupKnobsWithDefaults(knobs);
    }

    setState({ envelope, filterEnvelope, lfo, lfo2 } = {}) {
        if (envelope) {
            this.envelope = envelopeSettings({ ...this.envelope, ...envelope });
            this.engine.setEnvelope(this.envelope);
            synthStorage.updateModuleSettings('envelope', this.envelope);
        }
        for (const [name, settings] of Object.entries({ lfo, lfo2 })) {
            if (!settings) continue;
            this.lfoSettings[name] = lfoSettings({ ...this.lfoSettings[name], ...settings });
            this.lfos[name].setSettings(this.lfoSettings[name]);
            synthStorage.updateModuleSettings(name, this.lfoSettings[name]);
        }
        if (filterEnvelope) {
            this.filterEnvelope.setSettings(filterEnvelope);
            synthStorage.updateModuleSettings('filterEnvelope', this.filterEnvelope.settings);
        }
        this.render();
    }

    getState() {
        return {
            envelope: { ...this.envelope }, filterEnvelope: { ...this.filterEnvelope.settings },
            lfo: { ...this.lfoSettings.lfo }, lfo2: { ...this.lfoSettings.lfo2 }
        };
    }

    resetToDefaults() {
        synthStorage.resetModuleToDefaults('envelope', false);
        synthStorage.resetModuleToDefaults('filterEnvelope', false);
        synthStorage.resetModuleToDefaults('lfo', false);
        synthStorage.resetModuleToDefaults('lfo2');
        this.envelope = envelopeSettings(synthStorage.getModuleSettings('envelope'));
        this.engine.setEnvelope(this.envelope);
        this.filterEnvelope.setSettings(synthStorage.getModuleSettings('filterEnvelope'));
        for (const name of ['lfo', 'lfo2']) {
            this.lfoSettings[name] = lfoSettings(synthStorage.getModuleSettings(name));
            this.lfos[name].setSettings(this.lfoSettings[name]);
        }
        this.render();
    }

    render() {
        document.querySelectorAll('[data-envelope-param],[data-filter-envelope-param],[data-lfo-param]').forEach(input => {
            const parameter = input.dataset.envelopeParam || input.dataset.filterEnvelopeParam || input.dataset.lfoParam;
            const settings = input.dataset.envelopeParam ? this.envelope : input.dataset.filterEnvelopeParam ? this.filterEnvelope.settings
                : this.lfoSettings[input.closest('[data-lfo]').dataset.lfo];
            const value = settings[parameter];
            const percentage = parameter === 'sustain' || parameter === 'depth';
            input.value = value * (percentage ? 100 : 1);
            const text = percentage ? `${Math.round(value * 100)}%` : parameter === 'rate' ? `${value.toFixed(1)}Hz`
                : parameter === 'amount' ? `${value > 0 ? '+' : ''}${value}st` : formatTime(value);
            input.closest('.knob-controller').querySelector('.modulation-value').textContent = text;
            input.setAttribute('aria-valuetext', text);
            updateKnobRotation(input);
        });
        for (const panel of document.querySelectorAll('[data-lfo]')) {
            const settings = this.lfoSettings[panel.dataset.lfo];
            for (const [attribute, value] of [['data-lfo-waveform', settings.waveform], ['data-lfo-destination', settings.destination]]) {
                panel.querySelectorAll(`[${attribute}]`).forEach(button => {
                    const selected = button.getAttribute(attribute) === value;
                    button.classList.toggle('selected', selected);
                    button.setAttribute('aria-pressed', String(selected));
                });
            }
            const hint = panel.querySelector('[data-lfo-hint]');
            if (hint) hint.textContent = settings.depth === 0 ? 'Raise Amount to add modulation'
                : settings.destination === 'volume' ? 'Volume tremolo'
                : this.filter.settings.enabled ? 'Filter cutoff modulation' : 'Enable LP, HP or BP to hear the LFO';
            this.drawLFO(panel, settings);
        }
        const filterHint = document.querySelector('[data-filter-envelope-hint]');
        if (filterHint) filterHint.textContent = !this.filter.settings.enabled ? 'Enable LP, HP or BP to hear the envelope'
            : this.filterEnvelope.settings.amount === 0 ? 'Turn Amount to shape the filter cutoff'
            : 'Retriggers per note; releases after the last key';
        this.drawEnvelope('[data-envelope-curve]', this.envelope);
        this.drawEnvelope('[data-filter-envelope-curve]', this.filterEnvelope.settings);
    }

    drawEnvelope(selector, settings) {
        const path = document.querySelector(selector);
        if (!path) return;
        const { attack, decay, sustain, release } = settings;
        const total = attack + decay + release;
        const a = 12 + 16 + 190 * attack / total;
        const d = a + 16 + 190 * decay / total;
        const s = d + 52;
        const y = 68 - sustain * 52;
        path.setAttribute('d', `M12 68 L${a} 16 L${d} ${y} L${s} ${y} L308 68`);
    }

    drawLFO(panel, settings) {
        const path = panel.querySelector('[data-lfo-curve]');
        if (!path) return;
        const { waveform, rate, depth } = settings;
        const points = [];
        for (let x = 0; x <= 296; x++) {
            const phase = x / 296 * rate % 1;
            const sample = waveform === 'sine' ? Math.sin(phase * Math.PI * 2)
                : waveform === 'triangle' ? 2 / Math.PI * Math.asin(Math.sin(phase * Math.PI * 2))
                : waveform === 'square' ? (phase < 0.5 ? 1 : -1) : phase * 2 - 1;
            points.push(`${x ? 'L' : 'M'}${x + 12} ${42 - sample * depth * 26}`);
        }
        path.setAttribute('d', points.join(' '));
    }

    destroy() {
        this.filterEnvelope.destroy();
        Object.values(this.lfos).forEach(lfo => lfo.destroy());
        this.amplitude.disconnect();
        this.output.disconnect();
    }
}
