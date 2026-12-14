/**
 * A drawn solar system for the hero and for the entry video: a glowing Sun at the right edge, tilted orbit rings,
 * and planets that travel their rings. The Earth sits on its own ring at a fixed spot: in the hero the real 3D
 * Earth is placed there, in the video a shaded 2D Earth is drawn there (opts.earth).
 *
 * Everything that is not drawing (layout, orbit angles, the loop) is plain maths so it can be unit-tested.
 * All motion is a pure function of time `t`, and with a loop length every planet makes a whole number of turns,
 * so a video rendered for `loop` seconds repeats without a visible jump.
 */
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

/** name, orbit radius (fraction of the Sun-to-Earth distance), size (px at 1000 wide), colour, turns per loop, start angle */
export const PLANETS = [
  { name: 'Mercury', orbit: 0.38, size: 2.6, c: ['#d7d2cb', '#8b857d'], turns: 6, phase: 1.0 },
  { name: 'Venus', orbit: 0.66, size: 4.4, c: ['#f6dfb0', '#c08a3e'], turns: 5, phase: 3.9 },
  { name: 'Earth', orbit: 1, size: 0, c: ['#6fb7ff', '#1f5fb8'], turns: 0, phase: 0, earth: true },
  { name: 'Mars', orbit: 1.34, size: 3.4, c: ['#f0a07a', '#a84b2a'], turns: 3, phase: 2.2 },
  { name: 'Jupiter', orbit: 1.86, size: 10.5, c: ['#f2dcc0', '#b98456'], turns: 2, phase: 5.1, bands: true },
  { name: 'Saturn', orbit: 2.4, size: 8.6, c: ['#f5e6bf', '#c4a468'], turns: 2, phase: 0.7, ring: true },
  { name: 'Uranus', orbit: 2.85, size: 5.6, c: ['#bff3f0', '#5fb7bd'], turns: 1, phase: 4.4 },
  { name: 'Neptune', orbit: 3.25, size: 5.4, c: ['#8fb0ff', '#3052c8'], turns: 1, phase: 2.9 },
];
export const LOOP = 24;                                   // seconds: one full repeat of the picture
export const TILT = -0.1;                                 // radians: the whole plane is slightly tilted
export const FLATTEN = 0.3;                               // orbit height / width

/**
 * Geometry for a canvas of W x H. `earth` is where the Earth must sit (px). The Sun is placed at the right edge on
 * the Earth's own height, so the Earth's ring passes exactly through `earth`.
 */
export function solarLayout(W, H, earth = { x: W * 0.64, y: H * 0.54 }) {
  const sx = W * 0.985, a1 = (sx - earth.x) / Math.cos(TILT);    // Earth's orbit semi-major axis (px)
  const sun = { x: sx, y: earth.y + a1 * Math.sin(TILT) };       // chosen so the Earth's ring passes through `earth` at angle PI
  const sunR = Math.max(34, Math.min(W, H * 1.5) * 0.075);
  const orbits = PLANETS.map((p) => ({ ...p, rx: a1 * p.orbit, ry: a1 * p.orbit * FLATTEN }));
  return { sun, sunR, a1, orbits, earth };
}

/** Angle of a planet on its ring at time t. Whole turns per LOOP, so t and t + LOOP give the same picture. */
export const angleAt = (p, t) => p.phase + (TAU * p.turns * t) / LOOP;

/** Point on a ring (centre c, radii rx, ry), rotated by TILT, at angle a. */
export function ringPoint(c, rx, ry, a, tilt = TILT) {
  const x = Math.cos(a) * rx, y = Math.sin(a) * ry, co = Math.cos(tilt), si = Math.sin(tilt);
  return [c.x + x * co - y * si, c.y + x * si + y * co];
}

/** The Earth's ring is made to pass through `earth`: at its leftmost point (angle PI). */
export const earthAngle = Math.PI;

/** Tiny seeded PRNG so the star dust is identical on every frame and in the video. */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let dust = null;
function dustFor(W, H, n) {
  if (dust && dust.W === W && dust.H === H && dust.n === n) return dust.list;
  const r = rng(77), list = Array.from({ length: n }, () => ({ x: r() * W, y: r() * H, s: 0.4 + r() * 1.1, a: 0.25 + r() * 0.6, p: r() * TAU, f: 0.5 + r() * 1.5 }));
  dust = { W, H, n, list }; return list;
}

function sunGlow(g, s, sunR, t, k) {
  const pulse = 1 + Math.sin(t * TAU / LOOP * 2) * 0.04;
  const halo = g.createRadialGradient(s.x, s.y, sunR * 0.2, s.x, s.y, sunR * 7 * pulse);
  halo.addColorStop(0, `rgba(255, 190, 90, ${0.55 * k})`); halo.addColorStop(0.18, `rgba(255, 150, 60, ${0.22 * k})`); halo.addColorStop(1, 'rgba(255, 120, 40, 0)');
  g.fillStyle = halo; g.fillRect(s.x - sunR * 8, s.y - sunR * 8, sunR * 16, sunR * 16);
  const core = g.createRadialGradient(s.x - sunR * 0.2, s.y - sunR * 0.2, sunR * 0.1, s.x, s.y, sunR);
  core.addColorStop(0, '#fffbe6'); core.addColorStop(0.45, '#ffd66b'); core.addColorStop(1, '#ff9a2e');
  g.fillStyle = core; g.beginPath(); g.arc(s.x, s.y, sunR, 0, TAU); g.fill();
  // thin rays that slowly turn
  g.save(); g.translate(s.x, s.y); g.rotate((t * TAU) / LOOP);
  for (let i = 0; i < 24; i++) { g.rotate(TAU / 24); g.fillStyle = `rgba(255, 210, 120, ${(i % 2 ? 0.1 : 0.18) * k})`; g.fillRect(sunR * 1.05, -1, sunR * (i % 2 ? 1.4 : 2.4), 2); }
  g.restore();
}

function ball(g, x, y, r, [c0, c1], sun, extra) {
  // shaded from the Sun: light side toward it
  const dx = sun.x - x, dy = sun.y - y, d = Math.hypot(dx, dy) || 1, lx = dx / d, ly = dy / d;
  const gr = g.createRadialGradient(x + lx * r * 0.45, y + ly * r * 0.45, r * 0.1, x, y, r * 1.05);
  gr.addColorStop(0, c0); gr.addColorStop(0.55, c1); gr.addColorStop(1, '#040814');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  if (extra) extra(g, x, y, r);
}

/**
 * Draw one frame. opts: { alpha (0..1 for everything), earth: false | { r, tex }, low }
 * `tex` is an optional <canvas>/<img> with an equirectangular Earth map for the video's 2D Earth.
 */
export function drawSolar(g, W, H, t, opts = {}) {
  const { alpha = 1, earth = false, low = false, layout = solarLayout(W, H) } = opts;
  const { sun, sunR, orbits } = layout, sc = Math.max(0.6, W / 1000);
  g.save(); g.globalAlpha = alpha;
  // star dust
  const n = low ? 70 : 150;
  for (const d of dustFor(W, H, n)) { const tw = 0.6 + 0.4 * Math.sin(d.p + (t * TAU * d.f) / LOOP * 2); g.fillStyle = `rgba(235, 242, 255, ${d.a * tw})`; g.beginPath(); g.arc(d.x, d.y, d.s * 0.7 * sc, 0, TAU); g.fill(); }
  sunGlow(g, sun, sunR, t, 1);
  // rings
  g.lineWidth = 1;
  for (const o of orbits) {
    g.strokeStyle = o.earth ? 'rgba(120, 200, 255, 0.34)' : 'rgba(170, 200, 240, 0.15)';
    g.beginPath(); g.ellipse(sun.x, sun.y, o.rx, o.ry, TILT, 0, TAU); g.stroke();
  }
  // asteroid belt between Mars and Jupiter
  const mars = orbits[3], jup = orbits[4], belt = (mars.rx + jup.rx) / 2, br = rng(5);
  if (!low) for (let i = 0; i < 110; i++) { const a = br() * TAU + (t * TAU * 0.5) / LOOP, k = 1 + (br() - 0.5) * 0.07, [x, y] = ringPoint(sun, belt * k, belt * k * FLATTEN, a); g.fillStyle = `rgba(200, 190, 175, ${0.25 + br() * 0.35})`; g.fillRect(x, y, 1.3, 1.3); }
  // planets
  for (const o of orbits) {
    if (o.earth) continue;
    const [x, y] = ringPoint(sun, o.rx, o.ry, angleAt(o, t)), r = Math.max(1.6, o.size * sc);
    if (o.ring) { g.save(); g.translate(x, y); g.rotate(TILT - 0.35); g.strokeStyle = 'rgba(235, 215, 170, 0.75)'; g.lineWidth = Math.max(1, r * 0.22); g.beginPath(); g.ellipse(0, 0, r * 2.1, r * 0.62, 0, Math.PI, TAU); g.stroke(); g.restore(); }
    ball(g, x, y, r, o.c, sun, o.bands ? (gg, bx, by, br2) => { gg.save(); gg.beginPath(); gg.arc(bx, by, br2, 0, TAU); gg.clip(); gg.strokeStyle = 'rgba(150, 100, 60, 0.45)'; gg.lineWidth = br2 * 0.18; for (const k of [-0.35, 0.05, 0.4]) { gg.beginPath(); gg.moveTo(bx - br2, by + br2 * k); gg.lineTo(bx + br2, by + br2 * k); gg.stroke(); } gg.restore(); } : null);
    if (o.ring) { g.save(); g.translate(x, y); g.rotate(TILT - 0.35); g.strokeStyle = 'rgba(235, 215, 170, 0.85)'; g.lineWidth = Math.max(1, r * 0.22); g.beginPath(); g.ellipse(0, 0, r * 2.1, r * 0.62, 0, 0, Math.PI); g.stroke(); g.restore(); }
    // a faint label for the big ones
    if (!low && r > 4.5) { g.fillStyle = 'rgba(200, 220, 255, 0.45)'; g.font = `${Math.round(10 * sc)}px Inter, Arial, sans-serif`; g.fillText(o.name, x + r + 5, y - r); }
  }
  // the Earth (video only): a shaded 2D globe with a rotating map, atmosphere and the Moon
  if (earth) {
    const e = layout.earth, r = earth.r;
    const glow = g.createRadialGradient(e.x, e.y, r * 0.9, e.x, e.y, r * 1.5); glow.addColorStop(0, 'rgba(90, 170, 255, 0.55)'); glow.addColorStop(1, 'rgba(90, 170, 255, 0)');
    g.fillStyle = glow; g.beginPath(); g.arc(e.x, e.y, r * 1.5, 0, TAU); g.fill();
    g.save(); g.beginPath(); g.arc(e.x, e.y, r, 0, TAU); g.clip();
    if (earth.tex) { const tw = earth.tex.width, th = earth.tex.height, sh = r * 2, sw = sh * (tw / th), off = ((t / LOOP) * sw * 2) % sw; for (const dx of [-sw, 0, sw]) g.drawImage(earth.tex, e.x - r - off + dx, e.y - r, sw, sh); }
    else { g.fillStyle = '#1f5fb8'; g.fillRect(e.x - r, e.y - r, r * 2, r * 2); }
    const sh2 = g.createRadialGradient(e.x + r * 0.55, e.y - r * 0.1, r * 0.2, e.x, e.y, r * 1.1);
    sh2.addColorStop(0, 'rgba(255,255,255,0.18)'); sh2.addColorStop(0.5, 'rgba(0,0,0,0.05)'); sh2.addColorStop(1, 'rgba(0,4,20,0.9)');
    g.fillStyle = sh2; g.fillRect(e.x - r, e.y - r, r * 2, r * 2); g.restore();
    const [mx, my] = [e.x + Math.cos(t * TAU * 4 / LOOP) * r * 2, e.y + Math.sin(t * TAU * 4 / LOOP) * r * 0.5];
    if (Math.sin(t * TAU * 4 / LOOP) > 0 || Math.hypot(mx - e.x, my - e.y) > r) ball(g, mx, my, r * 0.27, ['#e9e9ea', '#8a8d95'], sun, null);
  }
  g.restore();
}

/** Live renderer for a canvas. Pauses when hidden. Returns { resize, setEarth, setAlpha, destroy }. */
export function startSolar(canvas, { low = false, reduced = false, earth, loop = true } = {}) {
  const g = canvas.getContext('2d');
  if (!g) return { resize() {}, setEarth() {}, setAlpha() {}, destroy() {} };
  let W = 1, H = 1, dpr = 1, raf = 0, alive = true, visible = true, alpha = 1, t0 = 0, e = earth, layout = null, paused = false;
  const frame = (now) => {
    raf = 0; if (!alive) return;
    if (!t0) t0 = now; const t = reduced ? 3 : ((now - t0) / 1000) % (LOOP * 8);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (alpha > 0.01) drawSolar(g, W, H, t, { alpha, low, layout });
    if (loop && visible && !reduced && !paused) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf && alive && visible) raf = requestAnimationFrame(frame); };
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) wake(); }, { threshold: 0 }); io.observe(canvas);
  return {
    resize(w, h, earthAt) {
      dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5); W = Math.max(1, w); H = Math.max(1, h);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      e = earthAt || e || { x: W * 0.64, y: H * 0.54 }; layout = solarLayout(W, H, e); wake();
      if (reduced) frame(performance.now());
    },
    setEarth(x, y) { e = { x, y }; layout = solarLayout(W, H, e); },
    setAlpha(a) { alpha = a; if (a > 0.01) wake(); else if (!raf) frame(performance.now()); },
    pause(v) { paused = !!v; if (!paused) wake(); },
    destroy() { alive = false; cancelAnimationFrame(raf); io.disconnect(); },
  };
}
