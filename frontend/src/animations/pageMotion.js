/**
 * Shared page motion for Locations, Dashboard, My Account and About (step 6).
 * Pure helpers are unit-tested; DOM helpers use the motion tokens, honour reduced motion and data-fx='static'.
 */
import { splitText, STAGGER, reducedMotion } from './motion.js';
import { h } from '../utils/dom.js';

const staticFx = () => reducedMotion() || document.documentElement.dataset.fx === 'static';

/** Tilt + glare from a pointer position inside a box (0..1 each). Returns degrees and glare position in %. */
export function tiltAngles(px, py, max = 8) {
  const cx = Math.min(1, Math.max(0, px)), cy = Math.min(1, Math.max(0, py));
  return { ry: (cx - 0.5) * 2 * max, rx: -(cy - 0.5) * 2 * max, gx: cx * 100, gy: cy * 100 };
}

/** Is it night in India (IST, UTC+5:30)? 18:30–05:59 counts as night. */
export function isNightIST(date = new Date()) {
  const m = (date.getUTCHours() * 60 + date.getUTCMinutes() + 330) % 1440;
  return m >= 18 * 60 + 30 || m < 6 * 60;
}

/** Which animated layers a themed weather scene needs. */
export function sceneSpec(icon, night = false) {
  const kind = { rain: 'rain', drizzle: 'rain', storm: 'storm', snow: 'snow', clear: 'clear', partly: 'partly', fog: 'fog', cloud: 'cloud' }[icon] || 'cloud';
  const clouds = { clear: 0, partly: 1, cloud: 3, fog: 2, rain: 3, storm: 3, snow: 2 }[kind];
  return {
    kind, night, clouds,
    sun: !night && (kind === 'clear' || kind === 'partly'),
    moon: night && (kind === 'clear' || kind === 'partly'),
    stars: night && kind !== 'storm' && kind !== 'rain',
    drops: kind === 'rain' ? 14 : kind === 'storm' ? 20 : 0,
    flakes: kind === 'snow' ? 16 : 0,
    lightning: kind === 'storm',
    fog: kind === 'fog',
  };
}

/** Stagger delay (s) for the i-th item in a batch, capped so long lists don't wait. */
export const staggerDelay = (i, each = STAGGER.block, cap = 0.5) => Math.min(cap, i * each);

/** Page header in the HUD language: kicker label, split-text title, hairline rule. */
export function pageHead(kicker, title, sub) {
  const h1 = h('h1', { text: title });
  const head = h('header', { class: 'page-head phead reveal' }, h('span', { class: 'hud-label phead__kicker', text: kicker }), h1, h('i', { class: 'hud-rule phead__rule', 'aria-hidden': 'true' }), sub ? h('p', { class: 'muted', text: sub }) : null);
  splitText(h1);
  requestAnimationFrame(() => requestAnimationFrame(() => head.classList.add('is-in')));
  return head;
}

/** Fade/slide children in as they enter the viewport, staggered within each batch. Returns a disposer. */
export function revealOnScroll(root, selector = '.glass, .reveal-item') {
  const items = [...root.querySelectorAll(selector)].filter((n) => !n.classList.contains('lcard'));
  if (staticFx() || !('IntersectionObserver' in window)) { items.forEach((n) => n.classList.add('rv-in')); return () => {}; }
  items.forEach((n) => n.classList.add('rv'));
  let batch = 0;
  const io = new IntersectionObserver((es) => {
    batch = 0;
    es.forEach((e) => { if (!e.isIntersecting) return; e.target.style.transitionDelay = `${staggerDelay(batch++)}s`; e.target.classList.add('rv-in'); io.unobserve(e.target); });
  }, { threshold: 0.08 });
  items.forEach((n) => io.observe(n));
  return () => io.disconnect();
}

/** 3D tilt with a moving glare; delegated on `host` for `[data-tilt]` children. Mouse/pen only. */
export function enableTilt(host, max = 7) {
  if (staticFx()) return () => {};
  const move = (e) => {
    const c = e.target.closest?.('[data-tilt]'); if (!c || e.pointerType === 'touch') return;
    if (e.target.closest('button, a, select, input')) { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); return; }   // never move a control away from under the pointer
    const r = c.getBoundingClientRect(), t = tiltAngles((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, max);
    c.style.setProperty('--ry', `${t.ry.toFixed(2)}deg`); c.style.setProperty('--rx', `${t.rx.toFixed(2)}deg`); c.style.setProperty('--gx', `${t.gx.toFixed(0)}%`); c.style.setProperty('--gy', `${t.gy.toFixed(0)}%`);
  };
  const out = (e) => { const c = e.target.closest?.('[data-tilt]'); if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); } };
  host.addEventListener('pointermove', move); host.addEventListener('pointerout', out);
  return () => { host.removeEventListener('pointermove', move); host.removeEventListener('pointerout', out); };
}

/** Packets travelling along SVG paths (data flow). Returns a disposer. `paths` are SVGPathElements. */
export function flowPackets(svg, paths, { per = 2, speed = 0.18 } = {}) {
  if (staticFx() || !paths.length || !paths[0].getTotalLength) return () => {};
  const NS = 'http://www.w3.org/2000/svg', dots = [];
  paths.forEach((p, pi) => { for (let k = 0; k < per; k++) { const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', '3.2'); c.setAttribute('class', 'arch__packet'); svg.append(c); dots.push({ c, p, len: p.getTotalLength(), off: (k / per + pi * 0.17) % 1 }); } });
  let raf = 0, t0 = performance.now(), vis = true;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { vis = es[0].isIntersecting; }, { threshold: 0 }) : null; io?.observe(svg);
  const tick = (now) => { raf = requestAnimationFrame(tick); if (!vis) return; const t = (now - t0) / 1000;
    for (const d of dots) { const u = (d.off + t * speed) % 1, pt = d.p.getPointAtLength(u * d.len); d.c.setAttribute('cx', pt.x.toFixed(1)); d.c.setAttribute('cy', pt.y.toFixed(1)); d.c.style.opacity = String(Math.sin(u * Math.PI)); } };
  raf = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(raf); io?.disconnect(); dots.forEach((d) => d.c.remove()); };
}
