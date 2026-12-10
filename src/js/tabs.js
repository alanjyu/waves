export default class SynthTabs {
    constructor(root, modules) {
        this.root = root;
        this.modules = modules;
        this.stage = root.querySelector('[data-synth-tab-stage]');
        this.tabs = [...root.querySelectorAll('[data-synth-tab]')];
        this.panels = [...root.querySelectorAll('[data-synth-panel]')];
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let saved;
        try { saved = localStorage.getItem('synthActiveTab'); } catch { /* Open the oscillators. */ }
        this.select(this.tabs.find(tab => tab.dataset.synthTab === saved) || this.tabs[0], false);
        for (const [index, tab] of this.tabs.entries()) {
            tab.addEventListener('click', () => this.select(tab));
            tab.addEventListener('keydown', event => {
                const next = event.key === 'ArrowRight' ? (index + 1) % this.tabs.length
                    : event.key === 'ArrowLeft' ? (index + this.tabs.length - 1) % this.tabs.length
                    : event.key === 'Home' ? 0 : event.key === 'End' ? this.tabs.length - 1 : null;
                if (next === null) return;
                event.preventDefault();
                this.tabs[next].focus({ preventScroll: true });
                this.select(this.tabs[next]);
            });
        }
        root.addEventListener('synth:module-layout', () => this.finish());
        let width = root.clientWidth;
        window.addEventListener('resize', () => {
            if (root.clientWidth === width) return;
            width = root.clientWidth;
            this.finish();
        });
        this.reducedMotion.addEventListener('change', () => {
            if (this.reducedMotion.matches) this.finish();
        });
    }

    select(tab, animate = true) {
        if (this.active === tab) return;
        const height = this.stage.getBoundingClientRect().height;
        this.finish();
        this.modules.modules.forEach(module => this.modules.finish(module));
        if (this.stage.contains(document.activeElement)) tab.focus({ preventScroll: true });
        this.active = tab;
        for (const button of this.tabs) {
            const selected = button === tab;
            button.setAttribute('aria-selected', String(selected));
            button.tabIndex = selected ? 0 : -1;
        }
        for (const panel of this.panels) panel.hidden = panel.id !== tab.getAttribute('aria-controls');
        this.modules.updateAllButton();
        try { localStorage.setItem('synthActiveTab', tab.dataset.synthTab); } catch { /* Tabs still work without storage. */ }
        if (!animate || this.reducedMotion.matches || typeof this.stage.animate !== 'function') return;
        const targetHeight = this.stage.getBoundingClientRect().height;
        this.stage.style.height = `${targetHeight}px`;
        this.stage.classList.add('synth-tab-stage--animating');
        const animation = this.stage.animate([{ height: `${height}px` }, { height: `${targetHeight}px` }], {
            duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both'
        });
        this.animation = animation;
        this.fade = this.panels.find(panel => !panel.hidden).animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 180, easing: 'ease-out', fill: 'both'
        });
        animation.onfinish = () => { if (this.animation === animation) this.finish(); };
    }

    finish() {
        this.animation?.cancel();
        this.fade?.cancel();
        this.animation = null;
        this.fade = null;
        this.stage.style.removeProperty('height');
        this.stage.classList.remove('synth-tab-stage--animating');
    }
}
