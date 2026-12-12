// Settings and records, kept in localStorage.
const KEY = 'p51.settings.v1';
const REC = 'p51.records.v1';

export const DEFAULTS = {
  tilt: false, // steer by tilting the phone instead of the stick
  stickMode: 'fixed', // 'fixed': the stick stays put; 'floating': it centres under the thumb
  gauges: true, // the floating instrument cluster
  invert: false, // stick: drag down = nose up (as a real stick) unless inverted
  sensitivity: 1,
  assist: 'normal', // 'arcade' | 'normal' | 'sim'
  units: 'imperial', // 'imperial' (mph, ft) | 'metric'
  quality: 'medium',
  volume: 0.8,
  haptics: true,
  livery: 'silver',
  loadout: 'auto', // bombs and rockets: see LOADOUTS in ordnance.js
  autoUpdate: true, // download new builds in the background and offer to install
  leadSight: true,
};

let cache = null;

export function settings() {
  if (cache) return cache;
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { s = {}; }
  cache = { ...DEFAULTS, ...s };
  return cache;
}

export function saveSettings(patch) {
  cache = { ...settings(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* storage full or blocked */ }
  return cache;
}

export function records() {
  try { return JSON.parse(localStorage.getItem(REC) || '{}'); } catch { return {}; }
}

/** Record a mission score; returns true if it beats the best. */
export function recordScore(mission, score) {
  const r = records();
  const best = r[mission] || 0;
  if (score > best) {
    r[mission] = score;
    try { localStorage.setItem(REC, JSON.stringify(r)); } catch { /* ignore */ }
    return true;
  }
  return false;
}

/** The assist settings for a level. */
export function assists(level) {
  if (level === 'arcade') return { coordinate: true, stallGuard: true, invulnerableCrash: false, damage: 0.5 };
  if (level === 'sim') return { coordinate: false, stallGuard: false, damage: 1.2 };
  return { coordinate: true, stallGuard: false, damage: 1 };
}
