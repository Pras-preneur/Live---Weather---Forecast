import { h } from '../utils/dom.js';
import { dayLabel, hourLabel, fmt } from '../utils/weather.js';

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const k of kids.flat()) if (k != null) el.append(k);
  return el;
}
const text = (x, y, str, attrs = {}) => { const t = s('text', { x, y, 'font-size': 11, fill: 'var(--text-dim)', ...attrs }); t.textContent = str; return t; };

/** 7-day chart: precipitation bars + max/min temperature lines. Accessible summary + data table. */
export function dailyChart(daily) {
  const W = 640, H = 250, L = 34, R = 12, T = 18, B = 36;
  const n = daily.length;
  const step = (W - L - R) / Math.max(1, n);
  const temps = daily.flatMap((d) => [d.tempMaxC, d.tempMinC]).filter((v) => v != null);
  const lo = Math.floor(Math.min(...temps) - 2), hi = Math.ceil(Math.max(...temps) + 2);
  const y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B - 62);
  const maxP = Math.max(5, ...daily.map((d) => d.precipitationMm || 0));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': `Seven day forecast. Highs from ${fmt(Math.min(...daily.map((d) => d.tempMaxC)))} to ${fmt(Math.max(...daily.map((d) => d.tempMaxC)))} degrees, total rain ${fmt(daily.reduce((a, d) => a + (d.precipitationMm || 0), 0), ' millimetres')}.` });
  for (let t = lo; t <= hi; t += Math.max(2, Math.ceil((hi - lo) / 4))) { svg.append(s('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), stroke: 'var(--border)', 'stroke-width': 1 }), text(4, y(t) + 4, `${t}°`)); }
  daily.forEach((d, i) => {
    const cx = L + step * (i + 0.5);
    const bh = ((d.precipitationMm || 0) / maxP) * 44;
    svg.append(s('rect', { x: cx - step * 0.24, y: H - B - bh, width: step * 0.48, height: Math.max(bh, 1), rx: 3, fill: 'var(--primary)', opacity: 0.75 }),
      text(cx, H - B - bh - 4, d.precipitationMm ? `${fmt(d.precipitationMm)}mm` : '', { 'text-anchor': 'middle', 'font-size': 10 }),
      text(cx, H - 10, dayLabel(d.date).split(' ').slice(0, 2).join(' '), { 'text-anchor': 'middle' }));
  });
  const line = (key, color) => {
    const pts = daily.map((d, i) => [L + step * (i + 0.5), y(d[key])]);
    svg.append(s('polyline', { points: pts.map((p) => p.join(',')).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
    pts.forEach(([x, yy], i) => svg.append(s('circle', { cx: x, cy: yy, r: 3.4, fill: color }), text(x, yy + (key === 'tempMaxC' ? -8 : 15), `${fmt(daily[i][key])}°`, { 'text-anchor': 'middle', fill: 'var(--text)', 'font-weight': 600 })));
  };
  line('tempMaxC', 'var(--amber)'); line('tempMinC', 'var(--cyan)');

  const table = h('details', { class: 'chart-table' }, h('summary', { text: 'View as table' }),
    h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Day', 'Weather', 'High', 'Low', 'Rain', 'Chance', 'Gust'].map((c) => h('th', { scope: 'col', text: c })))),
      h('tbody', {}, daily.map((d) => h('tr', {}, h('th', { scope: 'row', text: dayLabel(d.date) }), h('td', { text: d.summary }), h('td', { text: fmt(d.tempMaxC, '°C') }), h('td', { text: fmt(d.tempMinC, '°C') }),
        h('td', { text: fmt(d.precipitationMm, ' mm') }), h('td', { text: fmt(d.precipitationProbabilityPct, '%') }), h('td', { text: fmt(d.windGustMaxKmh, ' km/h') })))))));
  return h('figure', { class: 'chart' }, h('figcaption', { text: '7-day forecast' }), svg,
    h('div', { class: 'legend' }, h('span', { class: 'lg lg--hi', text: 'High' }), h('span', { class: 'lg lg--lo', text: 'Low' }), h('span', { class: 'lg lg--rain', text: 'Rain (mm)' })), table);
}

/** Next-48-hour chart: temperature line + chance-of-rain bars. */
export function hourlyChart(hourly) {
  if (!hourly?.length) return h('div');
  const W = 640, H = 170, L = 34, R = 12, T = 12, B = 26;
  const n = hourly.length, step = (W - L - R) / Math.max(1, n - 1);
  const temps = hourly.map((p) => p.temperatureC).filter((v) => v != null);
  const lo = Math.floor(Math.min(...temps) - 1), hi = Math.ceil(Math.max(...temps) + 1);
  const y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': `Next ${n} hours: temperature between ${fmt(Math.min(...temps))} and ${fmt(Math.max(...temps))} degrees; highest chance of rain ${fmt(Math.max(...hourly.map((p) => p.precipitationProbabilityPct || 0)), '%')}.` });
  svg.append(text(4, y(hi) + 4, `${hi}°`), text(4, y(lo) + 4, `${lo}°`));
  hourly.forEach((p, i) => {
    const x = L + step * i, bh = ((p.precipitationProbabilityPct || 0) / 100) * 50;
    svg.append(s('rect', { x: x - step * 0.35, y: H - B - bh, width: Math.max(step * 0.7, 2), height: Math.max(bh, 0.5), fill: 'var(--primary)', opacity: 0.55 }));
    if (i % 6 === 0) svg.append(text(x, H - 8, hourLabel(p.time), { 'text-anchor': 'middle' }));
  });
  svg.append(s('polyline', { points: hourly.map((p, i) => `${L + step * i},${y(p.temperatureC ?? lo)}`).join(' '), fill: 'none', stroke: 'var(--amber)', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }));
  return h('figure', { class: 'chart' }, h('figcaption', { text: 'Next 48 hours' }), svg,
    h('div', { class: 'legend' }, h('span', { class: 'lg lg--hi', text: 'Temperature' }), h('span', { class: 'lg lg--rain', text: 'Chance of rain' })));
}
