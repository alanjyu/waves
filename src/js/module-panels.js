export default class ModulePanels {
    constructor(root) {
        this.root = root;
        this.storageKey = 'synthModuleLayout';
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.allButton = root.querySelector('[data-modules-toggle]');
        this.modules = [...root.querySelectorAll('[data-synth-module]')].map(panel => ({
            panel,
            key: panel.dataset.synthModule,
            button: panel.querySelector('[data-module-toggle]'),
            body: panel.querySelector('.synth-module__body')
        }));
        const saved = this.load();
        for (const module of this.modules) {
            this.setExpanded(module, saved[module.key] !== false);
            module.button.addEventListener('click', () => {
                this.setExpandedModules([module], !module.expanded);
                this.save();
                this.updateAllButton();
            });
        }
        this.allButton?.addEventListener('click', () => {
            const modules = this.activeModules();
            const expand = modules.every(module => !module.expanded);
            this.setExpandedModules(modules, expand);
            this.save();
            this.updateAllButton();
        });
        // Return to intrinsic sizing if the viewport or motion preference changes.
        let width = root.clientWidth;
        window.addEventListener('resize', () => {
            if (root.clientWidth === width) return;
            width = root.clientWidth;
            this.modules.forEach(module => this.finish(module));
        });
        this.reducedMotion.addEventListener('change', () => {
            if (this.reducedMotion.matches) this.modules.forEach(module => this.finish(module));
        });
        this.updateAllButton();
    }

    setExpanded(module, expanded) {
        if (!expanded && module.body.contains(document.activeElement)) module.button.focus({ preventScroll: true });
        module.expanded = expanded;
        module.body.hidden = !expanded;
        module.body.inert = !expanded;
        module.body.setAttribute('aria-hidden', String(!expanded));
        module.panel.classList.toggle('synth-module--collapsed', !expanded);
        module.button.setAttribute('aria-expanded', String(expanded));
        module.button.title = `${expanded ? 'Collapse' : 'Expand'} ${module.button.textContent.trim()}`;
    }

    setExpandedModules(modules, expanded) {
        this.root.dispatchEvent(new Event('synth:module-layout'));
        // Read all current sizes before changing any grid sibling's final state.
        const changes = modules.filter(module => module.expanded !== expanded || module.animation).map(module => ({
            module,
            height: module.panel.getBoundingClientRect().height,
            bodyHeight: module.body.getBoundingClientRect().height,
            opacity: module.body.hidden ? 0 : Number(getComputedStyle(module.body).opacity)
        }));
        for (const { module } of changes) {
            this.finish(module);
            this.setExpanded(module, expanded);
        }
        if (this.reducedMotion.matches || typeof Element.prototype.animate !== 'function') return;

        // Measure the completed layout as a batch so cards sharing a grid row
        // reach the same height without a jump when their animations finish.
        for (const change of changes) {
            change.targetHeight = change.module.panel.getBoundingClientRect().height;
            if (expanded) change.bodyHeight = change.module.body.getBoundingClientRect().height;
        }
        for (const { module, height, bodyHeight, opacity, targetHeight } of changes) {
            const { panel, body } = module;
            body.hidden = false;
            body.style.height = `${bodyHeight}px`;
            panel.style.height = `${targetHeight}px`;
            panel.classList.add('synth-module--animating');
            const animation = panel.animate([
                { height: `${height}px` }, { height: `${targetHeight}px` }
            ], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' });
            module.animation = animation;
            module.fade = body.animate([
                { opacity }, { opacity: expanded ? 1 : 0 }
            ], { duration: expanded ? 220 : 160, easing: expanded ? 'ease-out' : 'ease-in', fill: 'both' });
            animation.onfinish = () => {
                if (module.animation === animation) this.finish(module);
            };
        }
    }

    finish(module) {
        module.animation?.cancel();
        module.fade?.cancel();
        module.animation = null;
        module.fade = null;
        module.panel.style.removeProperty('height');
        module.body.style.removeProperty('height');
        module.panel.classList.remove('synth-module--animating');
        module.body.hidden = !module.expanded;
    }

    updateAllButton() {
        if (!this.allButton) return;
        const modules = this.activeModules();
        const collapsed = modules.every(module => !module.expanded);
        this.allButton.setAttribute('aria-controls', modules.map(module => module.body.id).join(' '));
        this.allButton.querySelector('[data-modules-toggle-label]').textContent = collapsed ? 'Expand all' : 'Collapse all';
        this.allButton.dataset.action = collapsed ? 'expand' : 'collapse';
        this.allButton.setAttribute('aria-label', `${collapsed ? 'Expand' : 'Collapse'} all modules in this tab`);
    }

    activeModules() {
        return this.modules.filter(module => !module.panel.closest('[data-synth-panel]')?.hidden);
    }

    load() {
        try {
            const saved = JSON.parse(localStorage.getItem(this.storageKey));
            return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
        } catch { return {}; }
    }

    save() {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(Object.fromEntries(this.modules.map(module => [module.key, module.expanded]))));
        } catch { /* Panel toggles remain usable when storage is unavailable. */ }
    }
}
