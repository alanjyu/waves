import createEffectControls from './controls.js';
import { smooth } from '../engine/parameters.mjs';

export default class ReverbEffect {
    constructor(audioContext) {
        this.audioContext = audioContext;
        this.type = 'reverb';
        this.params = { size: 3, mix: 30 };
    }

    createEffect(effectSlot, controlsContainer) {
        const convolver = this.audioContext.createConvolver();
        const inputGain = this.audioContext.createGain();
        const outputGain = this.audioContext.createGain();
        const wetGain = this.audioContext.createGain();
        const dryGain = this.audioContext.createGain();

        // Set up initial values
        wetGain.gain.setValueAtTime(0.3, this.audioContext.currentTime);
        dryGain.gain.setValueAtTime(0.7, this.audioContext.currentTime);

        // Create impulse response
        this.createImpulseResponse(convolver, 3, 0.8);

        // Connect the audio graph
        inputGain.connect(convolver);
        inputGain.connect(dryGain);
        convolver.connect(wetGain);
        wetGain.connect(outputGain);
        dryGain.connect(outputGain);

        // Create controls
        this.createControls(effectSlot, controlsContainer, convolver, wetGain, dryGain);

        return {
            node: { input: inputGain, output: outputGain, convolver, wetGain, dryGain,
                destroy: () => [inputGain, outputGain, convolver, wetGain, dryGain].forEach(node => node.disconnect()) },
            params: { ...this.params }
        };
    }

    createControls(effectSlot, controlsContainer, convolver, wetGain, dryGain) {
        createEffectControls(effectSlot, controlsContainer, [
            { name: 'size', label: 'Room size', min: 0.1, max: 5, step: 0.1, value: 3,
                format: value => `${value.toFixed(1)}s`, change: value => this.createImpulseResponse(convolver, value, 0.8) },
            { name: 'mix', label: 'Wet/Dry', min: 0, max: 100, value: 30,
                format: value => `${value}%`, change: value => {
                    smooth(wetGain.gain, value / 100, this.audioContext.currentTime);
                    smooth(dryGain.gain, 1 - value / 100, this.audioContext.currentTime);
                } }
        ]);
    }

    createImpulseResponse(convolver, duration, decay) {
        const sampleRate = this.audioContext.sampleRate;
        const length = sampleRate * duration;
        const impulse = this.audioContext.createBuffer(2, length, sampleRate);
        
        for (let channel = 0; channel < 2; channel++) {
            const channelData = impulse.getChannelData(channel);
            for (let i = 0; i < length; i++) {
                const n = length - i;
                channelData[i] = (Math.random() * 2 - 1) * Math.pow(n / length, decay);
            }
        }
        
        convolver.buffer = impulse;
    }
}