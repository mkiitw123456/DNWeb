const storageKey = "ddstar-render-v1";
const listeners = new Set();
export function normalizePrefs(input) {
  return {
    limit: [30, 60, 144].includes(input?.limit) ? input.limit : 144,
    show: input?.show === true,
    christmas: input?.christmas !== false,
  };
}
function read() {
  try {
    return normalizePrefs(JSON.parse(localStorage.getItem(storageKey)));
  } catch {
    return normalizePrefs();
  }
}
let preferences = read();
export const prefs = () => preferences;
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function setPrefs(change) {
  preferences = normalizePrefs({ ...preferences, ...change });
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {}
  listeners.forEach((fn) => fn());
}

// Preserve fractional deadlines on e.g. 144 Hz monitors running a 60 FPS scene.
export function frameGate() {
  let due, rate;
  return (now, force = false) => {
    const limit = preferences.limit,
      interval = 1000 / limit;
    if (force || rate !== limit || due === undefined || now - due > interval) {
      rate = limit;
      due = now + interval;
      return true;
    }
    if (now + 0.45 < due) return false;
    due += interval;
    return true;
  };
}
export const renderMeter = { name: "", count: 0 };
export function rendered(name) {
  if (!preferences.show) return;
  renderMeter.name = name;
  renderMeter.count++;
}
