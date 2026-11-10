import { h } from '../utils/dom.js';
import { icon } from '../icons.js';

let toastHost;
export function toast(message, kind = 'info') {
  if (!toastHost) {
    toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const t = h('div', { class: `toast toast--${kind}`, text: message });
  toastHost.append(t);
  setTimeout(() => t.remove(), 5000);
}

export function skeleton(w = '100%', hgt = 14) {
  return h('div', { class: 'skeleton', style: { width: w, height: `${hgt}px` }, 'aria-hidden': 'true' });
}
export const skeletonBlock = (lines = 3) =>
  h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading' }, Array.from({ length: lines }, (_, i) => skeleton(i === lines - 1 ? '60%' : '100%')));

export function emptyState(title, text, action) {
  return h('div', { class: 'empty' }, h('h3', { text: title }), h('p', { text }), action || null);
}

export function errorView(err, retry) {
  const msg = err?.message || 'Something went wrong.';
  return h('div', { class: 'page page--narrow' }, h('div', { class: 'glass card empty', role: 'alert' },
    icon('alert', 28), h('h1', { class: 'empty__h', text: 'We couldn’t load this page' }), h('p', { text: msg }),
    h('button', { class: 'btn btn--primary', type: 'button', onClick: retry, text: 'Try again' })));
}

export function riskChip(level) {
  const sym = { Low: '●', Moderate: '▲', High: '◆', Severe: '⬣' }[level] || '○';
  return h('span', { class: `chip chip--${String(level || 'none').toLowerCase()}` }, h('span', { 'aria-hidden': 'true', text: sym }), level || 'Not assessed');
}

/** Progress ring (SVG). value 0-100. */
export function ring(value, { size = 84, label = '', color = 'var(--cyan)' } = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const r = 34, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 80 80'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true');
  for (const [stroke, off] of [['var(--border)', 0], [color, c * (1 - v / 100)]]) {
    const ci = document.createElementNS(NS, 'circle');
    ci.setAttribute('cx', 40); ci.setAttribute('cy', 40); ci.setAttribute('r', r); ci.setAttribute('fill', 'none');
    ci.setAttribute('stroke', stroke); ci.setAttribute('stroke-width', 7); ci.setAttribute('stroke-linecap', 'round');
    if (off) { ci.setAttribute('stroke-dasharray', c); ci.setAttribute('stroke-dashoffset', off); }
    svg.append(ci);
  }
  return h('div', { class: 'ring', style: { '--size': `${size}px` }, role: 'img', 'aria-label': `${label} ${Math.round(v)} percent`.trim() },
    svg, h('div', { class: 'ring__label' }, h('span', {}, `${Math.round(v)}%`, label ? h('small', { text: label }) : null)));
}

export function sparkline(values, { w = 120, hgt = 32, color = 'var(--cyan)' } = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`); svg.setAttribute('width', w); svg.setAttribute('height', hgt); svg.setAttribute('aria-hidden', 'true');
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * w},${hgt - 3 - ((v - min) / span) * (hgt - 6)}`).join(' ');
  const pl = document.createElementNS(NS, 'polyline');
  pl.setAttribute('points', pts); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', color); pl.setAttribute('stroke-width', 2); pl.setAttribute('stroke-linejoin', 'round');
  svg.append(pl);
  return svg;
}
