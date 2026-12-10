import Effects from '../src/js/effects.js';
import { synthStorage } from '../src/js/storage.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const peak = samples => samples.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0);
const rms = samples => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

export async function runEffectsAudioChecks() {
    const results = [];
    const bypass = { type: 'none', params: {} };
    function fixture() {
        document.querySelector('#controls').innerHTML = [1, 2].map(number => `
            <select id="effect${number}-type"><option value="none">Bypass</option><option value="delay">Delay</option><option value="chorus">Chorus</option><option value="reverb">Reverb</option></select>
            <div class="effect-controls" id="effect${number}-controls"></div>
        `).join('');
        synthStorage.updateModuleSettings('effects', { effect1: bypass, effect2: bypass });
    }
    async function render(effect1, effect2 = bypass) {
        fixture();
        const context = new OfflineAudioContext(2, 48000, 48000);
        const input = context.createGain(), output = context.createGain();
        const effects = new Effects(context, input, output);
        effects.setEffectsState({ effect1, effect2 });
        const source = context.createBufferSource();
        const impulse = context.createBuffer(1, 48000, 48000);
        impulse.getChannelData(0)[4800] = .5;
        source.buffer = impulse;
        const merger = context.createChannelMerger(2);
        source.connect(input); output.connect(merger, 0, 0); source.connect(merger, 0, 1);
        merger.connect(context.destination); source.start();
        const audio = await context.startRendering();
        const samples = audio.getChannelData(0);
        assert(peak(audio.getChannelData(1)) > .49, `Reference impulse renders: ${peak(audio.getChannelData(1))}`);
        assert(samples.every(Number.isFinite) && peak(samples) <= 1, 'Effects render finite, bounded audio');
        effects.resetToDefaults();
        return { samples, slice: (start, end) => samples.slice(start * 48000, end * 48000) };
    }
    const dry = await render(bypass);
    assert(Math.abs(dry.samples[4800] - .5) < .00001 && rms(dry.slice(.11, .9)) < 1e-8, `Bypass passes the original signal once: sample=${dry.samples[4800]}, peak=${peak(dry.samples)}, tail=${rms(dry.slice(.11, .9))}`);
    const delay = await render({ type: 'delay', params: { time: .1, feedback: 50, mix: 100 } });
    assert(peak(delay.slice(.195, .205)) > .49 && peak(delay.slice(.295, .305)) > .24, 'Delay time and feedback generate the expected echoes');
    assert(peak(delay.slice(.095, .105)) < .001, 'Fully wet delay removes the direct signal');
    const series = await render({ type: 'delay', params: { time: .1, feedback: 0, mix: 100 } }, { type: 'delay', params: { time: .07, feedback: 0, mix: 100 } });
    assert(peak(series.slice(.265, .275)) > .49 && peak(series.slice(.195, .205)) < .001, 'The two slots run in series');
    results.push({ test: 'Effects bypass, delay time, feedback, wet/dry, and serial routing' });

    const chorus = await render({ type: 'chorus', params: { rate: 1.5, depth: 100 } });
    assert(Math.abs(chorus.samples[4800] - .25) < .002 && peak(chorus.slice(.11, .15)) > .05, 'Chorus combines direct audio with a modulated delay');
    const chorusDry = await render({ type: 'chorus', params: { rate: 1.5, depth: 0 } });
    assert(Math.abs(chorusDry.samples[4800] - .5) < .002 && peak(chorusDry.slice(.11, .9)) < .001, 'Zero-depth chorus is dry');
    const reverb = await render({ type: 'reverb', params: { size: .5, mix: 100 } });
    assert(rms(reverb.slice(.12, .5)) > .00001 && peak(reverb.slice(.8, .99)) < .000001, 'Reverb produces a finite tail of the selected duration');
    results.push({ test: 'Chorus modulation/depth and reverb tail' });

    fixture();
    const context = new OfflineAudioContext(1, 4800, 48000);
    const create = context.createOscillator.bind(context);
    let created = 0, stopped = 0;
    context.createOscillator = () => {
        const node = create(), stop = node.stop.bind(node);
        created++;
        node.stop = (...args) => { stopped++; return stop(...args); };
        return node;
    };
    const effects = new Effects(context, context.createGain(), context.createGain());
    for (let index = 0; index < 12; index++) effects.setEffectsState({ effect1: { type: 'chorus' }, effect2: { type: 'chorus' } });
    assert(created === 24 && stopped === 22, 'Replacing chorus stops its retired LFOs');
    effects.setEffectsState({ effect1: { type: 'delay', params: { time: .15, feedback: 22, mix: 42 } } });
    const state = effects.getEffectsState();
    assert(state.effect1.params.time === .15 && state.effect1.params.mix === 42 && state.effect2.type === 'chorus', 'State restoration preserves independent slots');
    assert(document.querySelector('#effect1-time').closest('.effect-param').querySelector('.param-display').textContent === '150ms', 'Restoring parameters updates readouts');
    assert([...document.querySelectorAll('.effect-controls .knob')].every(knob => knob.querySelector('.knob-indicator')), 'Editing controls preserves their knob markup');
    effects.resetToDefaults();
    assert(stopped === created && effects.getEffectsState().effect1.type === null && effects.getEffectsState().effect2.type === null, 'Init bypasses both slots and stops all effect oscillators');
    results.push({ test: 'Effect replacement cleanup, independent state, readouts, and Init' });
    return results;
}
