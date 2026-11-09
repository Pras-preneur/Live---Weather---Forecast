/** localStorage that never throws (private mode, blocked storage). */
const mem = new Map();
export function getItem(key, fallback = null) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : v;
  } catch {
    return mem.has(key) ? mem.get(key) : fallback;
  }
}
export function setItem(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    mem.set(key, value);
  }
}
