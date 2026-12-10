import { applyTheme } from './theme.js';

// Use the site's saved theme; an absent preference follows the operating system.
export default class SynthThemeSettings {
    constructor(root) {
        this.select = root.querySelector('[data-synth-theme]');
        this.system = window.matchMedia('(prefers-color-scheme: dark)');
        this.preference = this.load();
        this.render();
        this.select.addEventListener('change', () => {
            this.preference = this.select.value;
            if (this.preference === 'system') {
                try { localStorage.removeItem('theme'); } catch { /* Keep the choice for this visit. */ }
            } else {
                applyTheme(this.preference);
            }
            this.render();
        });
        this.system.addEventListener('change', () => {
            if (this.preference === 'system') this.render();
        });
        window.addEventListener('storage', event => {
            if (event.key !== 'theme' && event.key !== null) return;
            this.preference = this.load();
            this.render();
        });
    }

    load() {
        let saved;
        try { saved = localStorage.getItem('theme'); } catch { /* Follow the system when storage is unavailable. */ }
        return saved === 'light' || saved === 'dark' ? saved : 'system';
    }

    render() {
        this.select.value = this.preference;
        document.documentElement.dataset.theme = this.preference === 'system'
            ? this.system.matches ? 'dark' : 'light' : this.preference;
    }
}
