import assert from 'node:assert/strict';
import { restoreMigratedSettings } from '../src/js/migrate-settings.js';

let values, replaced;
function fixture(settings, saved = {}) {
  values = new Map(Object.entries(saved));
  replaced = null;
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  globalThis.location = { pathname: '/', search: '?patch=1', hash: '#' + new URLSearchParams({ 'synth-migrate': JSON.stringify(settings) }) };
  globalThis.history = { replaceState: (state, title, url) => { replaced = url; } };
}

const settings = {
  theme: 'dark',
  synthSettings: JSON.stringify({ oscillator: { osc1: { volume: 23, waveform: 'triangle' } } }),
  synthModuleLayout: JSON.stringify({ osc2: false, filter: true }),
  synthActiveTab: 'effects'
};
fixture(settings);
restoreMigratedSettings();
for (const [key, value] of Object.entries(settings)) assert.equal(values.get(key), value);
assert.equal(replaced, '/?patch=1');

fixture(settings, { theme: 'light', synthSettings: '{"master":{"volume":20}}' });
restoreMigratedSettings();
assert.equal(values.get('theme'), 'light');
assert.equal(values.get('synthSettings'), '{"master":{"volume":20}}');
assert.equal(values.get('synthActiveTab'), 'effects');

for (const invalid of [null, [], { theme: 'invalid', synthSettings: 'bad JSON', synthModuleLayout: '{"osc1":"bad"}', synthActiveTab: 'unknown' }]) {
  fixture(invalid);
  restoreMigratedSettings();
  assert.equal(values.size, 0);
  assert.equal(replaced, '/?patch=1');
}
fixture({ synthSettings: '{"oscillator":{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"osc1":{"volume":23}}}' });
restoreMigratedSettings();
assert.equal(values.get('synthSettings'), '{"oscillator":{"osc1":{"volume":23}}}');
assert.equal({}.polluted, undefined);

fixture(settings);
globalThis.localStorage.getItem = () => { throw new Error('Storage unavailable'); };
restoreMigratedSettings();
assert.equal(replaced, '/?patch=1');
assert.equal(values.size, 0);

fixture(settings);
restoreMigratedSettings();
const { synthStorage } = await import('../src/js/storage.js');
assert.equal(synthStorage.getModuleSettings('oscillator').osc1.volume, 23);
assert.equal(synthStorage.getModuleSettings('oscillator').osc1.waveform, 'triangle');
console.log('Checked migration, existing preferences, invalid input, storage failures, and import before storage initialization.');
