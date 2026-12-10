import createEffectControls from './controls.js';
import { smooth } from '../engine/parameters.mjs';

export default class DelayEffect {
    constructor(audioContext) {
        this.audioContext = audioContext;
        this.type = 'delay';
        this.params = { time: 0.3, feedback: 30, mix: 30 };
    }

    createEffect(effectSlot, controlsContainer) {
        const delayNode = this.audioContext.createDelay(1.0);
        const feedbackGain = this.audioContext.createGain();
        const wetGain = this.audioContext.createGain();
        const dryGain = this.audioContext.createGain();
        const inputGain = this.audioContext.createGain();
        const outputGain = this.audioContext.createGain();

        // Set up initial values
        delayNode.delayTime.setValueAtTime(0.3, this.audioContext.currentTime);
        feedbackGain.gain.setValueAtTime(0.3, this.audioContext.currentTime);
        wetGain.gain.setValueAtTime(0.3, this.audioContext.currentTime);
        dryGain.gain.setValueAtTime(0.7, this.audioContext.currentTime);

        // Connect the audio graph
        inputGain.connect(delayNode);
        inputGain.connect(dryGain);
        delayNode.connect(feedbackGain);
        feedbackGain.connect(delayNode);
        delayNode.connect(wetGain);
        wetGain.connect(outputGain);
        dryGain.connect(outputGain);

        // Create controls
        this.createControls(effectSlot, controlsContainer, delayNode, feedbackGain, wetGain, dryGain);

        return {
            node: { input: inputGain, output: outputGain, delayNode, feedbackGain, wetGain, dryGain,
                destroy: () => [inputGain, outputGain, delayNode, feedbackGain, wetGain, dryGain].forEach(node => node.disconnect()) },
            params: { ...this.params }
        };
    }

    createControls(effectSlot, controlsContainer, delayNode, feedbackGain, wetGain, dryGain) {
        createEffectControls(effectSlot, controlsContainer, [
            { name: 'time', label: 'Time', min: 0.01, max: 1, step: 0.01, value: 0.3,
                format: value => `${Math.round(value * 1000)}ms`, change: value => smooth(delayNode.delayTime, value, this.audioContext.currentTime) },
            { name: 'feedback', label: 'Feedback', min: 0, max: 95, value: 30,
                format: value => `${value}%`, change: value => smooth(feedbackGain.gain, value / 100, this.audioContext.currentTime) },
            { name: 'mix', label: 'Wet/Dry', min: 0, max: 100, value: 30,
                format: value => `${value}%`, change: value => {
                    smooth(wetGain.gain, value / 100, this.audioContext.currentTime);
                    smooth(dryGain.gain, 1 - value / 100, this.audioContext.currentTime);
                } }
        ]);
    }
}