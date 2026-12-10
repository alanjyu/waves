import { updateKnobRotation } from './knobs.js';
import { synthStorage } from './storage.js';
import ReverbEffect from './effects/reverb.js';
import ChorusEffect from './effects/chorus.js';
import DelayEffect from './effects/delay.js';

export default class Effects {
    constructor(audioContext, inputNode, outputNode) {
        this.audioContext = audioContext;
        this.inputNode = inputNode;
        this.outputNode = outputNode;
        this.restoring = true;
        
        // Initialize effect instances
        this.effectTypes = {
            reverb: new ReverbEffect(audioContext),
            chorus: new ChorusEffect(audioContext),
            delay: new DelayEffect(audioContext)
        };
        
        // Initialize effects state
        this.effects = {
            effect1: { type: null, node: null, params: {} },
            effect2: { type: null, node: null, params: {} }
        };
        
        this.setupEffectChain();
        this.setupEffectControls();
        this.setEffectsState(synthStorage.getModuleSettings('effects'));
        this.restoring = false;
    }

    setupEffectChain() {
        // Create effect slots
        this.effect1Input = this.audioContext.createGain();
        this.effect1Output = this.audioContext.createGain();
        this.effect2Input = this.audioContext.createGain();
        this.effect2Output = this.audioContext.createGain();
        
        // Connect the chain: input -> effect1 -> effect2 -> output
        this.inputNode.connect(this.effect1Input);
        this.effect1Output.connect(this.effect2Input);
        this.effect2Output.connect(this.outputNode);
        
        // Initially bypass both effects
        this.effect1Input.connect(this.effect1Output);
        this.effect2Input.connect(this.effect2Output);
    }

    setupEffectControls() {
        // Setup effect type selection
        const effect1Type = document.getElementById('effect1-type');
        const effect2Type = document.getElementById('effect2-type');
        
        effect1Type?.addEventListener('change', (e) => {
            const controlsContainer = document.getElementById('effect1-controls');
            this.updateEffect('effect1', e.target.value, controlsContainer);
            this.save();
        });

        effect2Type?.addEventListener('change', (e) => {
            const controlsContainer = document.getElementById('effect2-controls');
            this.updateEffect('effect2', e.target.value, controlsContainer);
            this.save();
        });
        for (const slot of ['effect1', 'effect2']) {
            document.getElementById(`${slot}-controls`)?.addEventListener('input', event => {
                if (!event.target.matches('[data-effect-param]')) return;
                this.effects[slot].params[event.target.dataset.effectParam] = Number(event.target.value);
                this.save();
            });
        }
    }

    updateEffect(effectSlot, effectType, controlsContainer, params = {}) {
        if (!controlsContainer) return;
        if (!Object.hasOwn(this.effectTypes, effectType)) effectType = 'none';
        document.getElementById(`${effectSlot}-type`).value = effectType;
        const root = controlsContainer.closest('.synth');
        root?.dispatchEvent(new Event('synth:module-layout'));
        // Clean up existing effect
        if (this.effects[effectSlot].node) {
            this.disconnectEffect(effectSlot);
        }

        // Clear controls
        controlsContainer.innerHTML = '';

        if (effectType === 'none') {
            this.effects[effectSlot] = { type: null, node: null, params: {} };
            this.setupBypass(effectSlot);
            return;
        }

        // Create new effect
        const effectInstance = this.effectTypes[effectType];
        if (!effectInstance) return;

        const result = effectInstance.createEffect(effectSlot, controlsContainer);
        this.effects[effectSlot] = {
            type: effectType,
            node: result.node,
            params: result.params
        };

        // Connect the effect to the chain
        this.connectEffect(effectSlot);
        for (const input of controlsContainer.querySelectorAll('[data-effect-param]')) {
            const value = params?.[input.dataset.effectParam];
            if (!Number.isFinite(value)) continue;
            input.value = value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }

    connectEffect(effectSlot) {
        const effect = this.effects[effectSlot];
        if (!effect.node) return;

        if (effectSlot === 'effect1') {
            // Disconnect bypass
            this.effect1Input.disconnect(this.effect1Output);
            // Connect effect
            this.effect1Input.connect(effect.node.input);
            effect.node.output.connect(this.effect1Output);
        } else if (effectSlot === 'effect2') {
            // Disconnect bypass
            this.effect2Input.disconnect(this.effect2Output);
            // Connect effect
            this.effect2Input.connect(effect.node.input);
            effect.node.output.connect(this.effect2Output);
        }
    }

    disconnectEffect(effectSlot) {
        const effect = this.effects[effectSlot];
        if (!effect.node) return;

        // Disconnect effect nodes
        if (effectSlot === 'effect1') {
            this.effect1Input.disconnect(effect.node.input);
            effect.node.output.disconnect(this.effect1Output);
        } else if (effectSlot === 'effect2') {
            this.effect2Input.disconnect(effect.node.input);
            effect.node.output.disconnect(this.effect2Output);
        }

        // Setup bypass
        this.setupBypass(effectSlot);
        effect.node.destroy?.();
    }

    setupBypass(effectSlot) {
        if (effectSlot === 'effect1') {
            this.effect1Input.connect(this.effect1Output);
        } else if (effectSlot === 'effect2') {
            this.effect2Input.connect(this.effect2Output);
        }
    }

    // Initialize all knob rotations for existing effects
    initializeKnobRotations() {
        const effectInputs = document.querySelectorAll('.effect-slot input[type="range"]');
        effectInputs.forEach(input => {
            updateKnobRotation(input);
        });
    }

    // Get the current state of all effects
    getEffectsState() {
        return {
            effect1: { type: this.effects.effect1.type, params: { ...this.effects.effect1.params } },
            effect2: { type: this.effects.effect2.type, params: { ...this.effects.effect2.params } }
        };
    }

    // Set effects state programmatically
    setEffectsState(state) {
        if (state.effect1) {
            const controlsContainer = document.getElementById('effect1-controls');
            this.updateEffect('effect1', state.effect1.type, controlsContainer, state.effect1.params);
        }
        if (state.effect2) {
            const controlsContainer = document.getElementById('effect2-controls');
            this.updateEffect('effect2', state.effect2.type, controlsContainer, state.effect2.params);
        }
        this.save();
    }

    // Reset all effects to default (none) state
    resetToDefaults() {
        // Reset effect selectors to 'none'
        const effect1Select = document.getElementById('effect1-type');
        const effect2Select = document.getElementById('effect2-type');
        
        if (effect1Select) {
            effect1Select.value = 'none';
            const controlsContainer = document.getElementById('effect1-controls');
            this.updateEffect('effect1', 'none', controlsContainer);
        }
        
        if (effect2Select) {
            effect2Select.value = 'none';
            const controlsContainer = document.getElementById('effect2-controls');
            this.updateEffect('effect2', 'none', controlsContainer);
        }
        
        // Reset all effect instances to their defaults
        Object.values(this.effectTypes).forEach(effect => {
            if (typeof effect.resetToDefaults === 'function') {
                effect.resetToDefaults();
            }
        });
        this.save();
    }

    save() {
        if (!this.restoring) synthStorage.updateModuleSettings('effects', this.getEffectsState());
    }
}
