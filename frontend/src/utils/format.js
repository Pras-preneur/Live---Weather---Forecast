export const titleCase = (s = '') => String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const pct = (n) => `${Math.round(n)}%`;
export const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
export const HAZARDS = ['flood', 'heavy_rainfall', 'cyclone', 'heatwave', 'drought', 'landslide'];
export const hazardLabel = (h) => titleCase(h);
export const RISK_ICON = { Low: '●', Moderate: '▲', High: '◆', Severe: '⬣' };
export const riskClass = (level = '') => `chip--${String(level).toLowerCase()}`;
export function formatTemp(c) {
  return c == null || Number.isNaN(Number(c)) ? '—' : `${Math.round(c)}°C`;
}
