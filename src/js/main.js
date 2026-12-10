import Hover from './hover.js';
import { restoreMigratedSettings } from './migrate-settings.js';

async function startSynth() {
  // Restore settings before the synthStorage singleton reads localStorage.
  restoreMigratedSettings();
  new Hover();
  const { default: Synth } = await import('./instrument.js');
  new Synth();
}

startSynth().catch(error => console.error('Could not initialize Synth.', error));
