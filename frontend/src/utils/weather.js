/** Presentation helpers for weather values: colour scales, glyphs, formatting. Pure, no DOM. */
export const ICON = { clear: '☀️', partly: '⛅', cloud: '☁️', fog: '🌫️', drizzle: '🌦️', rain: '🌧️', snow: '❄️', storm: '⛈️' };
export const glyph = (icon) => ICON[icon] || '☁️';

const lerp = (a, b, t) => a + (b - a) * t;
function ramp(stops, v) {
  if (v == null || Number.isNaN(v)) return [120, 130, 150];
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [v0, c0] = stops[i - 1]; const [v1, c1] = stops[i]; const t = (v - v0) / (v1 - v0);
      return c0.map((c, k) => Math.round(lerp(c, c1[k], t)));
    }
  }
  return stops[stops.length - 1][1];
}
export const LAYERS = {
  temperature: { label: 'Temperature', unit: '°C', key: 'temperatureC', stops: [[5, [70, 130, 255]], [18, [60, 200, 230]], [27, [90, 200, 110]], [34, [250, 200, 50]], [40, [245, 120, 40]], [46, [200, 30, 40]]], legend: [5, 18, 27, 34, 40, 46] },
  rain: { label: 'Rain now', unit: 'mm', key: 'precipitationMm', stops: [[0, [200, 215, 235]], [0.5, [120, 190, 250]], [2, [50, 120, 240]], [8, [110, 60, 200]], [20, [150, 20, 150]]], legend: [0, 0.5, 2, 8, 20] },
  wind: { label: 'Wind', unit: 'km/h', key: 'windSpeedKmh', stops: [[0, [90, 200, 110]], [20, [250, 200, 50]], [40, [245, 120, 40]], [70, [200, 30, 40]]], legend: [0, 20, 40, 70] },
};
export const layerColor = (layer, v) => `rgb(${ramp(LAYERS[layer].stops, v).join(',')})`;
/** Readable text colour (black/white) for a given rgb() background. */
export function textOn(rgbStr) {
  const [r, g, b] = rgbStr.match(/\d+/g).map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? '#07101f' : '#ffffff';
}
export const fmt = (v, unit = '', digits = 0) => (v == null || Number.isNaN(v) ? '—' : `${Number(v).toFixed(digits)}${unit}`);
export const compass = (deg) => (deg == null ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]);
export const dayLabel = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const hourLabel = (iso) => iso.slice(11, 16);
export const timeAgo = (iso, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};
