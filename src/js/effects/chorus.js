import createEffectControls from './controls.js';
import { smooth } from '../engine/parameters.mjs';

export default class ChorusEffect {
    constructor(audioContext) {
        this.audioContext = audioContext;
        this.type = 'chorus';
        this.params = { rate: 0.5, depth: 50 };
    }

    createEffect(effectSlot, controlsContainer) {
        const delayNode = this.audioContext.createDelay(0.05);
        const lfo = this.audioContext.createOscillator();
        const lfoGain = this.audioContext.createGain();
        const wetGain = this.audioContext.createGain();
        const dryGain = this.audioContext.createGain();
        const inputGain = this.audioContext.createGain();
        const outputGain = this.audioContext.createGain();

        // Set up initial values
        delayNode.delayTime.setValueAtTime(0.02, this.audioContext.currentTime);
        lfo.frequency.setValueAtTime(0.5, this.audioContext.currentTime);
        lfoGain.gain.setValueAtTime(0.005, this.audioContext.currentTime);
        wetGain.gain.setValueAtTime(0.25, this.audioContext.currentTime);
        dryGain.gain.setValueAtTime(0.75, this.audioContext.currentTime);

        // Connect the audio graph
        inputGain.connect(delayNode);
        inputGain.connect(dryGain);
        lfo.connect(lfoGain);
        lfoGain.connect(delayNode.delayTime);
        delayNode.connect(wetGain);
        wetGain.connect(outputGain);
        dryGain.connect(outputGain);

        // Start the LFO
        lfo.start();

        // Create controls
        this.createControls(effectSlot, controlsContainer, lfo, lfoGain, wetGain, dryGain);

        return {
            node: { input: inputGain, output: outputGain, delayNode, wetGain, dryGain, lfo, lfoGain,
                destroy: () => {
                    lfo.stop();
                    [inputGain, outputGain, delayNode, wetGain, dryGain, lfo, lfoGain].forEach(node => node.disconnect());
                } },
            params: { ...this.params }
        };
    }

    createControls(effectSlot, controlsContainer, lfo, lfoGain, wetGain, dryGain) {
        createEffectControls(effectSlot, controlsContainer, [
            { name: 'rate', label: 'Rate', min: 0.1, max: 5, step: 0.1, value: 0.5,
                format: value => `${value.toFixed(1)}Hz`, change: value => smooth(lfo.frequency, value, this.audioContext.currentTime) },
            { name: 'depth', label: 'Depth', min: 0, max: 100, value: 50,
                format: value => `${value}%`, change: value => {
                    smooth(lfoGain.gain, value / 100 * 0.01, this.audioContext.currentTime);
                    smooth(wetGain.gain, value / 100 * 0.5, this.audioContext.currentTime);
                    smooth(dryGain.gain, 1 - value / 100 * 0.5, this.audioContext.currentTime);
                } }
        ]);
    }
}