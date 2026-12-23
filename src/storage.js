const KEY = 'neotris';
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 15;

const settings = { best: 0, startLevel: MIN_LEVEL, music: true, sfx: true };

// Returns the live settings object; save() updates it in place.
export function load() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY));
  } catch {
    // Storage blocked or corrupt: play with the defaults.
  }
  if (Number.isFinite(stored?.best)) settings.best = Math.max(0, Math.floor(stored.best));
  if (Number.isFinite(stored?.startLevel)) {
    settings.startLevel = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.floor(stored.startLevel)));
  }
  if (typeof stored?.music === 'boolean') settings.music = stored.music;
  if (typeof stored?.sfx === 'boolean') settings.sfx = stored.sfx;
  return settings;
}

export function save(patch) {
  Object.assign(settings, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage blocked or full: settings last until the page closes.
  }
}
