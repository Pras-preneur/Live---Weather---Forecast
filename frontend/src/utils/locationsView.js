const RANK = { Low: 0, Moderate: 1, High: 2, Severe: 3 };
/** Highest alert level in a forecast, or null. */
export function topAlert(fc) {
  let best = null;
  for (const a of fc?.alerts || []) if (!best || (RANK[a.level] ?? 0) > (RANK[best.level] ?? 0)) best = a;
  return best;
}
export const rain24 = (fc) => Number(fc?.daily?.[0]?.precipitationMm) || 0;

/** items: [{city, fc|null}]. opts: {q, filter: all|saved|alerts, sort: name|temp|rain|risk, saved:Set<id>} */
export function filterSort(items, { q = '', filter = 'all', sort = 'name', saved = new Set() } = {}) {
  const needle = q.trim().toLowerCase();
  let out = items.filter(({ city }) => !needle || `${city.name} ${city.state || ''}`.toLowerCase().includes(needle));
  if (filter === 'saved') out = out.filter(({ city }) => saved.has(city.id));
  if (filter === 'alerts') out = out.filter(({ fc }) => topAlert(fc));
  const num = (v) => (Number.isFinite(v) ? v : -Infinity);
  const key = { temp: ({ fc }) => num(fc?.current?.temperatureC), rain: ({ fc }) => num(rain24(fc)), risk: ({ fc }) => RANK[topAlert(fc)?.level] ?? -1 }[sort];
  return [...out].sort((a, b) => (key ? key(b) - key(a) : 0) || a.city.name.localeCompare(b.city.name));
}
