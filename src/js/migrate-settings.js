const KEYS = ['theme', 'synthSettings', 'synthModuleLayout', 'synthActiveTab'];

function validatedValue(key, value) {
  if (typeof value !== 'string' || value.length > 65536) return null;
  if (key === 'theme') return ['light', 'dark'].includes(value) ? value : null;
  if (key === 'synthActiveTab') return ['osc', 'envelopes', 'lfos', 'effects'].includes(value) ? value : null;
  const parsed = JSON.parse(value, (name, entry) =>
    ['__proto__', 'constructor', 'prototype'].includes(name) ? undefined : entry);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (key === 'synthModuleLayout' && Object.values(parsed).some(entry => typeof entry !== 'boolean')) return null;
  return JSON.stringify(parsed);
}

// Import once from the old URL's fragment, before loading the audio modules.
export function restoreMigratedSettings() {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const migrated = fragment.get('synth-migrate');
  if (!migrated) return;
  try {
    if (migrated.length > 65536) return;
    const settings = JSON.parse(migrated);
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return;
    for (const key of KEYS) {
      try {
        const value = validatedValue(key, settings[key]);
        if (value !== null && localStorage.getItem(key) === null) localStorage.setItem(key, value);
      } catch { /* Skip malformed settings or unavailable storage. */ }
    }
  } catch { /* An invalid migration fragment must not prevent playing. */ }
  finally {
    fragment.delete('synth-migrate');
    const hash = fragment.toString();
    history.replaceState(null, '', location.pathname + location.search + (hash ? '#' + hash : ''));
  }
}
