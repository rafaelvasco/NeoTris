import { MODES, modeById } from './modes.js';

const KEY = 'neotris';
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 15;

// Records are 0 until the first one; times are in ms.
const RECORDS = MODES.filter((mode) => mode.record).map((mode) => mode.record.key);
const settings = { mode: MODES[0].id, startLevel: MIN_LEVEL, music: true, sfx: true };
for (const key of RECORDS) settings[key] = 0;

// Returns the live settings object; save() updates it in place.
export function load() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY));
  } catch {
    // Storage blocked or corrupt: play with the defaults.
  }
  for (const key of RECORDS) {
    if (Number.isFinite(stored?.[key])) settings[key] = Math.max(0, Math.floor(stored[key]));
  }
  if (modeById(stored?.mode)) settings.mode = stored.mode;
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
