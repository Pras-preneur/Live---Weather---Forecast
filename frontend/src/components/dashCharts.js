import { h } from '../utils/dom.js';
import { niceMax, linePoints, LEVEL_COLOR } from '../utils/chartMath.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
const txt = (x, y, t, attrs = {}) => { const e = s('text', { x, y, 'font-size': 10, fill: 'currentColor', opacity: 0.7, ...attrs }); e.textContent = t; return e; };

/** Vertical bars (e.g. daily rainfall). items: [{label, value, title}] */
export function columnChart(items, { unit = '', color = 'var(--cyan)', w = 320, hgt = 150, ariaLabel = 'Bar chart' } = {}) {
  const max = niceMax(Math.max(0, ...items.map((i) => i.value))), padB = 20, padT = 14, bw = (w - 30) / items.length;
  const svg = s('svg', { viewBox: `0 0 ${w} ${hgt}`, class: 'chart', role: 'img', 'aria-label': ariaLabel });
  svg.append(s('title', {}, `${ariaLabel}: ${items.map((i) => `${i.label} ${i.value}${unit}`).join(', ')}`));
  for (const f of [0, 0.5, 1]) { const y = padT + (1 - f) * (hgt - padT - padB); svg.append(s('line', { x1: 28, x2: w, y1: y, y2: y, stroke: 'currentColor', opacity: 0.12 }), txt(0, y + 3, `${Math.round(max * f)}`)); }
  items.forEach((it, i) => {
    const bh = (it.value / max) * (hgt - padT - padB), x = 30 + i * bw + bw * 0.18;
    const r = s('rect', { x, y: hgt - padB - bh, width: bw * 0.64, height: Math.max(1.5, bh), rx: 3, fill: it.color || color, class: 'chart__bar', style: `--i:${i}` }); r.append(s('title', {}, it.title || `${it.label}: ${it.value}${unit}`));
    svg.append(r, txt(x + bw * 0.32, hgt - 6, it.label, { 'text-anchor': 'middle' }));
  });
  return svg;
}

/** Area/line chart. values: numbers; labels: sparse x labels [index -> text]. */
export function lineChart(values, { labels = {}, unit = '', color = 'var(--gold, #f1d58a)', w = 320, hgt = 150, ariaLabel = 'Line chart' } = {}) {
  const svg = s('svg', { viewBox: `0 0 ${w} ${hgt}`, class: 'chart', role: 'img', 'aria-label': ariaLabel });
  if (values.length < 2) return svg;
  const lo = Math.floor(Math.min(...values)), hi = Math.ceil(Math.max(...values)), top = 12, bot = 22, left = 30;
  const pts = linePoints(values, w - left, hgt - top - bot, 4, { min: lo, max: hi }).map(([x, y]) => [x + left, y + top]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const id = `g${Math.random().toString(36).slice(2, 7)}`;
  const grad = s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': 0.35 }), s('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0 }));
  svg.append(s('defs', {}, grad), s('title', {}, `${ariaLabel}: from ${lo}${unit} to ${hi}${unit}`));
  for (const [v, y] of [[hi, top], [lo, hgt - bot]]) svg.append(s('line', { x1: left, x2: w, y1: y, y2: y, stroke: 'currentColor', opacity: 0.12 }), txt(0, y + 3, `${v}${unit}`));
  svg.append(s('path', { d: `${d} L${pts.at(-1)[0]},${hgt - bot} L${pts[0][0]},${hgt - bot}Z`, fill: `url(#${id})` }), s('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.2, 'stroke-linejoin': 'round', class: 'chart__line', pathLength: 1 }));
  for (const [i, t] of Object.entries(labels)) svg.append(txt(pts[i][0], hgt - 6, t, { 'text-anchor': 'middle' }));
  return svg;
}

/** Horizontal risk bars. items: [{label, score 0-1, level}] */
export function riskBars(items) {
  return h('ul', { class: 'rbars' }, items.map((x, i) => h('li', {}, h('span', { class: 'rbars__l', text: x.label }),
    h('span', { class: 'rbars__t', role: 'img', 'aria-label': `${x.label}: ${x.level}, score ${Math.round(x.score * 100)} out of 100` }, h('i', { style: { width: `${Math.max(3, x.score * 100)}%`, background: LEVEL_COLOR[x.level] || 'var(--cyan)', '--i': i } })),
    h('b', { class: 'rbars__v', text: x.level }))));
}

/** Count a number up inside el (instant when reduced motion). */
export function countUp(el, to, { ms = 900, reduced = false, suffix = '' } = {}) {
  if (reduced || !Number.isFinite(to)) { el.textContent = `${Math.round(to)}${suffix}`; return; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); el.textContent = `${Math.round(to * (1 - (1 - k) ** 3))}${suffix}`; if (k < 1 && el.isConnected !== false) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
