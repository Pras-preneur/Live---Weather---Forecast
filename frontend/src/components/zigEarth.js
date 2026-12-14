import { h, hasWebGL } from '../utils/dom.js';
import { TIERS } from '../three/quality.js';

/** Lean (deg) into the direction of travel: velocity in px/frame, clamped. */
export const zigLean = (vx, max = 9) => Math.max(-max, Math.min(max, vx * 0.9));
/** Gentle vertical float (px) at time t seconds. */
export const zigBob = (t, amp = 8, period = 7) => Math.sin((t / period) * Math.PI * 2) * amp;
/** Extra spin: scrolling pushes the Earth's clock forward (seconds of rotation per px scrolled). */
export const zigSpinBoost = (dScroll, k = 0.012) => Math.min(1.5, Math.abs(dScroll) * k);

/**
 * A small spinning Earth that follows the reader down a page and swaps sides at every section:
 * section 1 -> Earth on the left (text on the right), section 2 -> Earth on the right, and so on to the end.
 *
 * It lives in a zero-height sticky box at the top of the page, so it needs no `position: fixed` and survives
 * page transitions. Sections get `.zig-l` / `.zig-r` (the side the Earth is on) so CSS can leave room for it.
 * Motion is eased; with prefers-reduced-motion the Earth simply sits on the side of the section being read.
 *
 * Where WebGL is available the ball is the SAME live Earth as the home hero (shader, clouds, gold India borders with travelling pulses, pins),
 * spinning on its own, spinning faster as you scroll and leaning into each left/right sweep; otherwise the painted CSS globe stays.
 *
 * `fadeIn` (home): the Earth only appears once the first section reaches the lower part of the screen.
 */
export function createZigEarth(sections, { fadeIn = false } = {}) {
  const globe = h('div', { class: 'zig__globe' });
  const ball = h('div', { class: 'zig__ball', 'aria-hidden': 'true' }, globe, h('div', { class: 'zig__shade' }), h('div', { class: 'zig__glow' }));
  const el = h('div', { class: 'zig', 'aria-hidden': 'true' }, ball);
  const reduced = !!matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  sections.forEach((s, i) => s.classList.add('zig-sec', i % 2 ? 'zig-r' : 'zig-l'));
  let scroller = null, raf = 0, alive = true, x = null, op = 0, io = null, visible = true;
  let gl = null, glSeq = 0, lastT = 0, lastScroll = 0, clock = 0, D = 0, ro = null;
  const staticFx = () => reduced || document.documentElement.dataset.fx === 'static';
  const lowFx = () => document.documentElement.dataset.fx === 'low';
  const glHost = h('div', { class: 'zig__gl' }); ball.prepend(glHost);

  async function buildGL() {
    if (gl || staticFx() || !hasWebGL()) return;
    const my = ++glSeq;
    try {
      const mod = await import('../three/heroEarth.js');
      const tier = lowFx() ? TIERS.low : TIERS.medium;                 // a small second Earth: never heavier than medium
      const e = await mod.createHeroEarth(glHost, { low: lowFx(), tier, onPins: () => {}, onFail: () => dropGL(), inputEl: null });
      if (!alive || my !== glSeq) { e.destroy(); return; }
      gl = e; ball.dataset.gl = '1'; sizeGL(); wake();
    } catch { dropGL(); }
  }
  function dropGL() { glSeq++; gl?.destroy?.(); gl = null; glHost.replaceChildren(); delete ball.dataset.gl; }
  function sizeGL() { if (!gl) return; D = Math.round(ball.clientWidth || 260); gl.resize(D, D); }

  // Paint the procedural Earth once, after first paint (same texture the sign-in planet uses).
  setTimeout(async () => {
    if (!alive) return;
    try {
      const { paintDay } = await import('../three/earthTexture.js');
      const c = document.createElement('canvas'); c.width = 1024; c.height = 512; paintDay(c);
      globe.style.setProperty('--tex', `url(${c.toDataURL('image/jpeg', 0.8)})`); globe.dataset.ready = 'true';
    } catch { /* the plain blue gradient stays */ }
  }, 80);

  /** target x (fraction of page width), opacity */
  function target() {
    const view = scroller.getBoundingClientRect(), mid = view.top + view.height * 0.5;
    const cs = sections.map((s) => { const r = s.getBoundingClientRect(); return r.top + r.height / 2; });
    let i = 0; while (i < cs.length - 1 && cs[i + 1] <= mid) i++;
    const f = cs.length < 2 || mid <= cs[0] ? 0 : mid >= cs[cs.length - 1] ? cs.length - 1 : i + (mid - cs[i]) / (cs[i + 1] - cs[i]);
    // even index = left (0.2), odd = right (0.8); cosine easing makes the swap happen as the reader crosses between sections
    const side = reduced ? (Math.round(f) % 2 ? 1 : 0) : (1 - Math.cos(Math.PI * f)) / 2;
    const first = sections[0].getBoundingClientRect().top - view.top, last = sections[sections.length - 1].getBoundingClientRect().bottom - view.top;
    const o = (fadeIn ? Math.max(0, Math.min(1, (view.height * 0.85 - first) / (view.height * 0.3))) : 1) * (last < view.height * 0.15 ? 0 : 1);
    return { x: 0.2 + 0.6 * side, o, view };
  }

  function tick(now = performance.now()) {
    raf = 0; if (!alive || !scroller) return;
    const dt = Math.min(0.1, lastT ? (now - lastT) / 1000 : 0.016); lastT = now; clock += dt;
    const t = target(), W = el.parentElement?.clientWidth || 900;
    el.style.setProperty('--vh', `${t.view.height}px`);
    const want = t.x * W, prev = x == null ? want : x;
    x = x == null || reduced ? want : x + (want - x) * 0.14; op = reduced ? t.o : op + (t.o - op) * 0.2;
    const vx = x - prev, st = scroller.scrollTop ?? window.scrollY ?? 0, dScroll = st - lastScroll; lastScroll = st;
    el.style.setProperty('--zx', `${x.toFixed(1)}px`); el.style.opacity = op.toFixed(3);
    if (!staticFx()) { el.style.setProperty('--zr', `${zigLean(vx).toFixed(2)}deg`); el.style.setProperty('--zy', `${zigBob(clock).toFixed(1)}px`); }
    if (gl && op > 0.02) gl.update({ x: D / 2, y: D / 2, r: D * 0.4, spin: 0.55, glow: 1, outline: 1, pins: 1, interactive: 0 }, dt + zigSpinBoost(dScroll));
    const moving = Math.abs(want - x) > 0.5 || Math.abs(t.o - op) > 0.01;
    if (moving || (gl && visible && op > 0.02) || (!staticFx() && visible && op > 0.02)) raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (!raf && alive && visible && scroller) { lastT = 0; raf = requestAnimationFrame(tick); } };

  return {
    el,
    /** call once the page is in the document */
    start(tries = 0) {
      if (!el.isConnected) { if (alive && tries < 120) requestAnimationFrame(() => this.start(tries + 1)); return; }   // the router mounts the page just after render()
      scroller = el.closest('.main') || document.scrollingElement; if (!scroller) return;
      (scroller === document.scrollingElement ? window : scroller).addEventListener('scroll', wake, { passive: true });
      addEventListener('resize', wake);
      const seen = new Set();   // the Earth runs while ANY section is on screen (watching only the first one froze it once the reader scrolled past)
      io = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target))); visible = seen.size > 0; if (visible) wake(); }, { threshold: 0 }); sections.forEach((sec) => io.observe(sec));
      ro = new ResizeObserver(() => { sizeGL(); wake(); }); ro.observe(ball);
      lastScroll = scroller.scrollTop ?? 0; x = null; tick(); buildGL();
    },
    destroy() { alive = false; cancelAnimationFrame(raf); io?.disconnect(); ro?.disconnect(); dropGL(); removeEventListener('resize', wake); (scroller === document.scrollingElement ? window : scroller)?.removeEventListener('scroll', wake); },
  };
}
