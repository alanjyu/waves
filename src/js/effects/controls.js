import { setupKnobsWithDefaults, updateKnobRotation } from '../knobs.js';

export default function createEffectControls(slot, container, parameters) {
    container.innerHTML = parameters.map(parameter => `
        <div class="effect-param">
            <span class="param-display">${parameter.format(parameter.value)}</span>
            <div class="knob-container">
                <input type="range" id="${slot}-${parameter.name}" data-effect-param="${parameter.name}" min="${parameter.min}" max="${parameter.max}" step="${parameter.step || 1}" value="${parameter.value}" aria-label="${slot === 'effect1' ? 'Effect 1' : 'Effect 2'} ${parameter.label}">
                <div class="knob"><div class="knob-indicator"></div></div>
            </div>
            <label for="${slot}-${parameter.name}">${parameter.label}</label>
        </div>
    `).join('');
    const defaults = {};
    for (const parameter of parameters) {
        const input = container.querySelector(`[data-effect-param="${parameter.name}"]`);
        input.addEventListener('input', () => {
            const value = Number(input.value);
            parameter.change(value);
            input.closest('.effect-param').querySelector('.param-display').textContent = parameter.format(value);
            input.setAttribute('aria-valuetext', parameter.format(value));
            updateKnobRotation(input);
        });
        input.setAttribute('aria-valuetext', parameter.format(parameter.value));
        defaults[`#${input.id}`] = { defaultValue: parameter.value };
    }
    setupKnobsWithDefaults(defaults);
}
