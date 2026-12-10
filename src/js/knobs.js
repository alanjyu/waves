/**
 * Utility functions for knob controls
 */

/**
 * Update visual knob rotation based on input value
 * @param {HTMLInputElement} inputElement - The range input element
 */
export function updateKnobRotation(inputElement) {
    if (!inputElement || !inputElement.parentNode) return;
    
    const knobIndicator = inputElement.parentNode.querySelector('.knob-indicator');
    if (!knobIndicator) return;
    
    const min = parseFloat(inputElement.min) || 0;
    const max = parseFloat(inputElement.max) || 100;
    const value = parseFloat(inputElement.value) || 0;
    
    // Prevent division by zero
    if (max === min) return;
    
    // Calculate rotation (270 degrees total range, starting from -135 degrees)
    const position = inputElement.dataset.scale === 'log' && min > 0
        ? Math.log(Math.max(min, value) / min) / Math.log(max / min)
        : (value - min) / (max - min);
    const percentage = Math.max(0, Math.min(1, position));
    const rotation = -135 + (percentage * 270);
    
    knobIndicator.style.transform = `rotate(${rotation}deg)`;
}

/**
 * Set up double-click reset functionality for a knob
 * @param {HTMLInputElement} inputElement - The input element
 * @param {number} defaultValue - The default value to reset to
 * @param {Function} onReset - Optional callback when reset occurs
 */
export function setupKnobDoubleClickReset(inputElement, defaultValue, onReset) {
    if (!inputElement || !inputElement.parentNode) return;
    
    const knobContainer = inputElement.parentNode;
    
    knobContainer.addEventListener('dblclick', (e) => {
        if (inputElement.matches(':disabled')) return;
        e.preventDefault();
        e.stopPropagation();
        
        // Reset to default value
        inputElement.value = defaultValue;
        
        // Update visual rotation
        updateKnobRotation(inputElement);
        
        // Trigger input event to update audio parameters
        const inputEvent = new Event('input', { bubbles: true });
        inputElement.dispatchEvent(inputEvent);
        
        // Call optional reset callback
        if (onReset && typeof onReset === 'function') {
            onReset(defaultValue);
        }
    });
    
    // Add visual feedback for double-click capability
    knobContainer.style.cursor = 'pointer';
    knobContainer.title = `Double-click to reset to ${defaultValue}`;
}

/**
 * Drag a knob vertically with a mouse, pen, or touch; retain native arrow-key input.
 */
export function setupKnobMouseDrag(inputElement, onDrag) {
    if (!inputElement || !inputElement.parentNode) return;
    const container = inputElement.parentNode;
    let drag = null;
    container.style.touchAction = 'none';
    inputElement.style.pointerEvents = 'none';

    const finish = event => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const pointerId = drag.pointerId;
        drag = null;
        container.style.cursor = 'pointer';
        document.body.style.userSelect = '';
        if (container.hasPointerCapture(pointerId)) container.releasePointerCapture(pointerId);
    };

    container.addEventListener('pointerdown', event => {
        if (inputElement.matches(':disabled') || drag || event.detail === 2) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        inputElement.focus({ preventScroll: true });
        drag = { pointerId: event.pointerId, y: event.clientY, value: Number(inputElement.value) };
        container.setPointerCapture(event.pointerId);
        container.style.cursor = 'ns-resize';
        document.body.style.userSelect = 'none';
    });

    container.addEventListener('pointermove', event => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (inputElement.matches(':disabled')) { finish(event); return; }
        event.preventDefault();
        const min = Number(inputElement.min) || 0;
        const max = Number(inputElement.max) || 100;
        const step = Number(inputElement.step) || 1;
        const delta = (drag.y - event.clientY) * 0.5 / 100;
        const value = inputElement.dataset.scale === 'log' && min > 0
            ? min * (max / min) ** (Math.log(Math.max(min, drag.value) / min) / Math.log(max / min) + delta)
            : drag.value + delta * (max - min);
        const stepped = min + Math.round((value - min) / step) * step;
        inputElement.value = Math.min(max, Math.max(min, stepped));
        updateKnobRotation(inputElement);
        inputElement.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof onDrag === 'function') onDrag(Number(inputElement.value));
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) container.addEventListener(type, finish);
}

/**
 * Initialize knob rotations for a set of input elements
 * @param {string|NodeList} selector - CSS selector or NodeList of input elements
 */
export function initKnobRotations(selector) {
    try {
        const inputs = typeof selector === 'string' 
            ? document.querySelectorAll(selector)
            : selector;
        
        if (!inputs || inputs.length === 0) return;
        
        inputs.forEach(input => updateKnobRotation(input));
    } catch (error) {
        console.warn('Error initializing knob rotations:', error);
    }
}

/**
 * Add knob rotation update to an input event listener
 * @param {HTMLInputElement} inputElement - The input element
 * @param {Function} callback - The original callback function
 * @returns {Function} - Enhanced callback that includes knob rotation
 */
export function withKnobRotation(inputElement, callback) {
    return function(event) {
        // Call the original callback
        const result = callback.call(this, event);
        
        // Update knob rotation
        updateKnobRotation(inputElement);
        
        return result;
    };
}

/**
 * Set up automatic knob rotation for input elements with knobs
 * @param {string} containerSelector - Selector for container element
 */
export function setupAutoKnobRotation(containerSelector = 'body') {
    const container = document.querySelector(containerSelector);
    if (!container) return;
    
    // Find all range inputs with knob siblings
    const inputs = container.querySelectorAll('input[type="range"]');
    
    inputs.forEach(input => {
        const knob = input.parentNode.querySelector('.knob');
        if (!knob) return;
        
        // Initialize position
        updateKnobRotation(input);
        
        // Add rotation update to existing event listeners
        const originalHandler = input.oninput;
        input.addEventListener('input', () => {
            updateKnobRotation(input);
        });
    });
}

/**
 * Setup knobs with default values and double-click reset functionality
 * @param {Object} knobConfigs - Object mapping selector to config {defaultValue, onReset}
 */
export function setupKnobsWithDefaults(knobConfigs) {
    Object.entries(knobConfigs).forEach(([selector, config]) => {
        const inputElement = document.querySelector(selector);
        if (!inputElement) return;
        
        const { defaultValue, onReset, onDrag } = config;
        
        // Initialize rotation
        updateKnobRotation(inputElement);
        
        // Setup double-click reset
        setupKnobDoubleClickReset(inputElement, defaultValue, onReset);
        
        // Setup mouse drag
        setupKnobMouseDrag(inputElement, onDrag);
    });
}
