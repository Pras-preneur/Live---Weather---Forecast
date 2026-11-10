/** Pure helpers for the SVG charts (no DOM). */
export function niceMax(v) {
  if (!Number.isFinite(v) || v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v)); const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
/** Map values to SVG points in a w x h box with padding. */
export function linePoints(values, w, hgt, pad = 4, { min, max } = {}) {
  const lo = min ?? Math.min(...values), hi = max ?? Math.max(...values), span = hi - lo || 1;
  return values.map((v, i) => [pad + (i / Math.max(1, values.length - 1)) * (w - 2 * pad), hgt - pad - ((v - lo) / span) * (hgt - 2 * pad)]);
}
export const LEVEL_COLOR = { Low: '#34d399', Moderate: '#fbbf24', High: '#fb923c', Severe: '#f87171' };
