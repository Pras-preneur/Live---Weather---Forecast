/**
 * The shared motion system. Every page takes its durations, easings, stagger, float and parallax values from
 * here (mirrored as CSS variables in styles/tokens.css), so the whole product moves with one voice.
 * Values are read from the reference pack: A (slow dolly, ease-in/out), B (sine loops), C (stepped glitch bursts),
 * D (hard exponential acceleration). Dependency-free: tween + timeline + scroll progress + text splitting.
 */
export const DUR = { micro: 0.12, ui: 0.24, panel: 0.52, scene: 1.2, transition: 2.0, dolly: 10, glitchMin: 0.08, glitchMax: 0.16 };
export const STAGGER = { text: 0.04, block: 0.07 };
export const FLOAT = { ampMin: 6, ampMax: 10, periodMin: 5, periodMax: 9 };
export const PARALLAX = { near: 1, mid: 0.5, far: 0.2 };

/* ------------------------------------------------------------------ easings (t: 0..1 → 0..1) */
export const linear = (t) => t;
export const power3In = (t) => t * t * t;
export const power3Out = (t) => 1 - (1 - t) ** 3;
export const power3InOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
export const expoIn = (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10));
export const expoOut = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
export const expoInOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2);
export const sineInOut = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
/** Stepped easing for glitch bursts: holds, then jumps. */
export const steps = (n) => (t) => Math.min(1, Math.floor(t * n) / n);
/** CSS-style cubic-bezier as a function. */
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) { const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= (X(t) - x) / d; }
    let lo = 0, hi = 1;
    if (t < 0 || t > 1) { t = x; for (let i = 0; i < 24; i++) { const v = X(t); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; } }
    return Y(t);
  };
}
export const EASE = { ui: cubicBezier(0.22, 0.9, 0.28, 1), scene: power3InOut, plunge: expoIn, out: power3Out, dolly: expoInOut, float: sineInOut, glitch: steps(1) };

/* ------------------------------------------------------------------ helpers */
export const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mapRange = (x, a, b, c = 0, d = 1) => lerp(c, d, clamp((x - a) / (b - a)));

/** Delay for each of `n` items (seconds). `from`: 'start' | 'end' | 'center'. */
export function stagger(n, each = STAGGER.text, from = 'start') {
  return Array.from({ length: n }, (_, i) => each * (from === 'end' ? n - 1 - i : from === 'center' ? Math.abs(i - (n - 1) / 2) : i));
}

/** Deterministic float parameters for the i-th floating element (varied phase, never in lockstep). */
export function floatParams(i, { soft = false, big = false } = {}) {
  const u = (salt) => ((((Math.sin((i + salt) * 12.9898 + 1.7) * 43758.5453) % 1) + 1) % 1);
  const [lo, hi] = soft ? [FLOAT.ampMin * 0.4, FLOAT.ampMin * 0.7] : big ? [FLOAT.ampMax, FLOAT.ampMax * 1.5] : [FLOAT.ampMin, FLOAT.ampMax];
  return { amp: lo + u(0) * (hi - lo), dur: FLOAT.periodMin + u(3) * (FLOAT.periodMax - FLOAT.periodMin), delay: -u(7) * FLOAT.periodMax };
}

/** Where a block is in its scroll journey: 0 when its top enters at `start` of the viewport, 1 when it reaches `end`. */
export function scrollProgress(top, _height, vh, start = 0.9, end = 0.1) {
  const from = vh * start, to = vh * end;
  return clamp((from - top) / (from - to));
}

/* ------------------------------------------------------------------ tween + timeline (requestAnimationFrame only) */
/**
 * tween({ duration (s), ease, delay (s), onUpdate(e, t), onComplete }) → { finished: Promise, kill() }.
 * Under prefers-reduced-motion it jumps straight to the end state.
 */
export function tween({ duration = DUR.ui, ease = EASE.ui, delay = 0, onUpdate, onComplete, immediate = reducedMotion() } = {}) {
  let raf = 0, killed = false, resolve;
  const finished = new Promise((r) => { resolve = r; });
  const end = () => { onUpdate?.(1, 1); onComplete?.(); resolve(); };
  if (immediate || duration <= 0) { queueMicrotask(() => { if (!killed) end(); else resolve(); }); }
  else {
    let t0 = 0;
    const step = (now) => {
      if (killed) return resolve();
      if (!t0) t0 = now + delay * 1000;
      const t = clamp((now - t0) / (duration * 1000));
      if (now >= t0) onUpdate?.(ease(t), t);
      if (t >= 1) return end();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  return { finished, kill() { killed = true; cancelAnimationFrame(raf); resolve(); } };
}

/** A tiny timeline: add(at, opts) places a tween at `at` seconds; play() resolves when all have finished. */
export function timeline() {
  const items = [];
  return {
    add(at, opts) { items.push({ at, opts }); return this; },
    play() {
      const running = items.map(({ at, opts }) => tween({ ...opts, delay: (opts.delay || 0) + at }));
      return { finished: Promise.all(running.map((r) => r.finished)).then(() => undefined), kill: () => running.forEach((r) => r.kill()) };
    },
    get duration() { return Math.max(0, ...items.map(({ at, opts }) => at + (opts.delay || 0) + (opts.duration ?? DUR.ui))); },
  };
}

/** Split an element's text into word or character spans (textContent only) with --i set for CSS staggering. */
export function splitText(el, { by = 'word' } = {}) {
  const text = el.textContent || '';
  el.setAttribute('aria-label', text.trim());
  const parts = by === 'char' ? [...text] : text.split(/(\s+)/);
  const frag = document.createDocumentFragment();
  let i = 0;
  for (const p of parts) {
    if (/^\s+$/.test(p)) { frag.append(p); continue; }
    const s = document.createElement('span'); s.className = `split split--${by}`; s.setAttribute('aria-hidden', 'true'); s.style.setProperty('--i', String(i++)); s.textContent = p; frag.append(s);
  }
  el.replaceChildren(frag);
  return i;
}
