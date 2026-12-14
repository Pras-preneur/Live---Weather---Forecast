/**
 * The animated background on every page (reference A): a deep-space field that you are slowly flying into.
 *  - a Milky-Way band and nebula washes painted once per resize,
 *  - three layers of stars moving outward from a focal point at different speeds (forward dolly with parallax),
 *  - a warm sun glow with thin orbit ellipses and small worlds (a quiet echo of the solar-system reference),
 *  - soft drifting dust particles, pointer / device-tilt parallax and a veil so text always reads.
 * Canvas 2D only (no WebGL needed). Modes: 'full', 'low' (30 fps, fewer stars, no parallax) and 'static'
 * (a single frame, for prefers-reduced-motion). The quality controller picks the mode and receives frame times.
 */
import { normalizePointer } from './skyMath.js';
import { TIERS } from './quality.js';

const TAU = Math.PI * 2;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Star field in polar coordinates around the focal point. `z` in (0,1]: 1 = nearest (fastest). */
export function makeStars(n, seed = 5) {
  const r = rng(seed);
  return Array.from({ length: n }, () => ({ a: r() * TAU, d: Math.sqrt(r()), z: 0.15 + 0.85 * r() ** 1.6, tw: r() * TAU, warm: r() < 0.14 }));
}
/** Advance stars outward (a slow dolly-in). Stars that leave the screen re-enter near the centre. */
export function stepStars(stars, dt, speed = 0.012) {
  for (const s of stars) { s.d += dt * speed * (0.25 + s.z * 1.6) * (0.35 + s.d); if (s.d > 1.25) { s.d = 0.02 + Math.random() * 0.05; s.a = Math.random() * TAU; } }
}

export function startSpace(host, { quality, saved = null, onModeChange = () => {} } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'sky__canvas'; canvas.setAttribute('aria-hidden', 'true'); host.append(canvas);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) { canvas.remove(); return { destroy() {}, setMode() {}, setEnabled() {}, mode: () => 'none' }; }
  const rm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const tierMode = () => (quality?.tier?.() === 'low' ? 'low' : 'full');
  let mode = rm?.matches ? 'static' : tierMode();
  let enabled = true, destroyed = false, raf = 0, last = 0, t = 0, skip = false, W = 0, H = 0, dpr = 1;
  const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  let back = null, stars = [], dust = [], focal = { x: 0.5, y: 0.4 };
  const low = () => mode !== 'full';
  const params = () => quality?.params?.() || TIERS.high;

  function paintBack() {
    const w = Math.round(W * 1.08), h = Math.round(H * 1.08), c = mk(w, h), g = c.getContext('2d'), r = rng(11);
    const bg = g.createLinearGradient(0, 0, w * 0.3, h);
    bg.addColorStop(0, '#02040b'); bg.addColorStop(0.5, '#040915'); bg.addColorStop(1, '#010207'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const wash = (x, y, rad, col, a) => { const q = g.createRadialGradient(x, y, 0, x, y, rad); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
    wash(w * 0.82, h * 0.1, w * 0.42, '43,60,255', 0.13);          // electric-blue nebula (C)
    wash(w * 0.16, h * 0.34, w * 0.36, '40,90,170', 0.12);
    wash(w * 0.5, h * 0.38, w * 0.3, '255,150,60', 0.06);          // warm core (A, D)
    // the Milky Way: a tilted band running lower-left → upper-right, like the diagonal in reference A
    g.save(); g.translate(w * 0.5, h * 0.52); g.rotate(-0.72);
    const len = Math.hypot(w, h) * 0.66, bw = Math.min(w, h) * 0.15;
    const core = g.createLinearGradient(0, -bw, 0, bw); core.addColorStop(0, 'rgba(120,150,210,0)'); core.addColorStop(0.5, 'rgba(165,160,190,0.10)'); core.addColorStop(1, 'rgba(120,150,210,0)');
    g.fillStyle = core; g.fillRect(-len, -bw, len * 2, bw * 2);
    const n = low() ? 2400 : 6000;
    for (let i = 0; i < n; i++) {
      const u = (r() + r() + r() - 1.5) * len * 0.72, v = (r() + r() + r() - 1.5) * bw * 0.85, a = 0.05 + r() * 0.5 * (1 - Math.min(1, Math.abs(v) / bw));
      g.fillStyle = r() < 0.16 ? `rgba(255,205,150,${a})` : `rgba(210,225,255,${a})`; const s = r() < 0.04 ? 1.5 : 0.8; g.fillRect(u, v, s, s);
    }
    for (let i = 0; i < 24; i++) { const u = (r() - 0.5) * len, v = (r() - 0.5) * bw * 0.7, rad = 16 + r() * 44, q = g.createRadialGradient(u, v, 0, u, v, rad); q.addColorStop(0, 'rgba(2,4,10,0.55)'); q.addColorStop(1, 'rgba(2,4,10,0)'); g.fillStyle = q; g.fillRect(u - rad, v - rad, rad * 2, rad * 2); }
    g.restore();
    return c;
  }

  function rebuild() {
    back = paintBack();
    const n = Math.round(params().stars * (low() ? 0.5 : 1) * Math.min(1.6, (W * H) / (1366 * 768)) ** 0.6);
    stars = makeStars(n);
    const r = rng(29);
    dust = Array.from({ length: Math.round((low() ? 6 : 26) * params().particles + 4) }, () => ({ x: r(), y: r(), z: 0.2 + r() * 0.8, s: 14 + r() * 46, a: 0.03 + r() * 0.07, vx: (r() - 0.5) * 0.004, vy: -0.001 - r() * 0.004, warm: r() < 0.5 }));
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, low() ? 1 : Math.min(1.5, params().dprCap));
    W = window.innerWidth; H = window.innerHeight; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    rebuild(); if (mode === 'static' || !raf) draw(0);
  }

  function drawWorld(px, py, tt) {
    // sun + thin orbit ellipses + small worlds (kept faint: it is a background, not a diagram)
    const S = Math.min(W, H), cx = focal.x * W + px, cy = focal.y * H * 0.9 + py;
    const pulse = 0.9 + 0.1 * Math.sin(tt * 0.9), rad = S * 0.085 * pulse, g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad * 3.4);
    g.addColorStop(0, 'rgba(255,236,190,0.55)'); g.addColorStop(0.18, 'rgba(255,170,70,0.28)'); g.addColorStop(0.5, 'rgba(255,120,40,0.08)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g; ctx.fillRect(cx - rad * 3.4, cy - rad * 3.4, rad * 6.8, rad * 6.8);
    ctx.lineWidth = 1;
    const orbits = [[0.2, 0.07, -0.4], [0.33, 0.11, -0.32], [0.5, 0.17, -0.25], [0.72, 0.25, -0.2], [0.98, 0.34, -0.15]];
    orbits.forEach(([rx, ry, tilt], i) => {
      ctx.beginPath(); ctx.ellipse(cx, cy, rx * S * 1.5, ry * S * 1.5, tilt, 0, TAU); ctx.strokeStyle = `rgba(190,210,255,${0.13 - i * 0.015})`; ctx.stroke();
      if (low() && i > 2) return;
      const a = tt * (0.12 / (1 + i * 0.7)) + i * 1.9, x = cx + Math.cos(a) * rx * S * 1.5, y = cy + Math.sin(a) * ry * S * 1.5;
      const rotx = Math.cos(tilt) * (x - cx) - Math.sin(tilt) * (y - cy), roty = Math.sin(tilt) * (x - cx) + Math.cos(tilt) * (y - cy);
      const col = i === 2 ? '90,160,255' : i === 4 ? '255,200,130' : '235,240,255', r = 2 + (i % 3);
      const hl = ctx.createRadialGradient(cx + rotx, cy + roty, 0, cx + rotx, cy + roty, r * 4); hl.addColorStop(0, `rgba(${col},.5)`); hl.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = hl; ctx.fillRect(cx + rotx - r * 4, cy + roty - r * 4, r * 8, r * 8); ctx.fillStyle = `rgba(${col},.95)`; ctx.beginPath(); ctx.arc(cx + rotx, cy + roty, r, 0, TAU); ctx.fill();
    });
  }

  function draw(dt) {
    t += dt;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.2); pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.2);
    const far = low() ? 0 : 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    // slow dolly: the painted space breathes in (1 → 1.045 over a 60 s cycle) while the pointer shifts it a little
    const breathe = 1 + 0.0225 * (1 - Math.cos((t / 60) * TAU)), bw = back.width * breathe, bh = back.height * breathe;
    ctx.drawImage(back, (W - bw) / 2 - pointer.x * 8 * far, (H - bh) / 2 - pointer.y * 5 * far, bw, bh);
    if (!low() || mode === 'static') drawWorld(-pointer.x * 14 * far, -pointer.y * 8 * far, t); else drawWorld(0, 0, t);
    // stars: three depths (z) moving outward from the focal point
    if (mode !== 'static') stepStars(stars, dt);
    const fx = focal.x * W, fy = focal.y * H, R = Math.hypot(W, H) * 0.6;
    for (const s of stars) {
      const x = fx + Math.cos(s.a) * s.d * R - pointer.x * 18 * s.z * far, y = fy + Math.sin(s.a) * s.d * R * 0.8 - pointer.y * 11 * s.z * far;
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
      const tw = 0.7 + 0.3 * Math.sin(t * (0.6 + s.z) + s.tw), a = Math.min(1, (0.25 + s.z * 0.75) * tw * Math.min(1, s.d * 6));
      ctx.fillStyle = s.warm ? `rgba(255,214,170,${a})` : `rgba(225,236,255,${a})`;
      const sz = s.z > 0.8 ? 1.9 : s.z > 0.5 ? 1.3 : 0.9; ctx.fillRect(x, y, sz, sz);
      if (s.z > 0.92 && !low()) { ctx.fillStyle = `rgba(200,220,255,${a * 0.18})`; ctx.fillRect(x - 3, y, 7, 1); }  // tiny lens streak on the nearest few
    }
    // soft particles
    ctx.globalCompositeOperation = 'lighter';
    for (const p of dust) {
      if (mode !== 'static') { p.x += p.vx * dt; p.y += p.vy * dt; if (p.y < -0.1) { p.y = 1.1; p.x = Math.random(); } if (p.x < -0.1) p.x = 1.1; if (p.x > 1.1) p.x = -0.1; }
      const x = p.x * W - pointer.x * 26 * p.z * far, y = p.y * H - pointer.y * 16 * p.z * far, g = ctx.createRadialGradient(x, y, 0, x, y, p.s);
      g.addColorStop(0, p.warm ? `rgba(255,190,120,${p.a})` : `rgba(120,160,255,${p.a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - p.s, y - p.s, p.s * 2, p.s * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    const v = ctx.createLinearGradient(0, 0, 0, H); v.addColorStop(0, 'rgba(0,0,0,0.38)'); v.addColorStop(0.5, 'rgba(0,0,0,0.3)'); v.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }

  const publish = () => { const r = document.documentElement.style; r.setProperty('--mx', pointer.x.toFixed(3)); r.setProperty('--my', pointer.y.toFixed(3)); };
  function frame(now) {
    raf = 0; if (destroyed || !enabled || document.hidden || mode === 'static') return;
    raf = requestAnimationFrame(frame);
    if (low()) { skip = !skip; if (skip) return; }
    const ms = last ? now - last : 16.7; last = now;
    draw(Math.min(ms, 50) / 1000); publish();
    quality?.report?.(ms, now);
  }
  function run() { if (raf || destroyed || !enabled || document.hidden) return; if (mode === 'static') { draw(0); return; } last = 0; raf = requestAnimationFrame(frame); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  function setMode(next) { if (next === mode) return; mode = next; stop(); resize(); run(); onModeChange(mode); }

  const unsubQ = quality?.onChange?.(() => { if (mode !== 'static') setMode(tierMode()); else { rebuild(); draw(0); } });
  const onMove = (e) => { [pointer.tx, pointer.ty] = normalizePointer(e.clientX, e.clientY, window.innerWidth, window.innerHeight); };
  const onTilt = (e) => { if (e.gamma == null) return; pointer.tx = Math.max(-1, Math.min(1, e.gamma / 30)); pointer.ty = Math.max(-1, Math.min(1, (e.beta - 40) / 30)); };
  const onVis = () => (document.hidden ? stop() : run());
  let rt = 0; const onResize = () => { clearTimeout(rt); rt = setTimeout(resize, 150); };
  const onRm = () => setMode(rm.matches ? 'static' : tierMode());
  window.addEventListener('pointermove', onMove, { passive: true });
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') window.addEventListener('deviceorientation', onTilt, { passive: true });
  window.addEventListener('resize', onResize); document.addEventListener('visibilitychange', onVis); rm?.addEventListener?.('change', onRm);
  resize(); run();
  return {
    mode: () => mode, setMode,
    setEnabled(on) { enabled = on; canvas.style.display = on ? '' : 'none'; if (on) run(); else stop(); },
    destroy() { destroyed = true; stop(); unsubQ?.(); window.removeEventListener('pointermove', onMove); window.removeEventListener('deviceorientation', onTilt); window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis); rm?.removeEventListener?.('change', onRm); canvas.remove(); },
  };
}
