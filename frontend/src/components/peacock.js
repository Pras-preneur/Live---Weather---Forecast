/**
 * Peacock feathers that orbit the figure. A feather is painted once as a sprite (shaft, thousands of iridescent barbs,
 * the blue-green "eye"), then drawn each frame on two canvases: those on the far side of the orbit go behind him, those
 * on the near side in front, bigger and brighter, so they really circle him. Plain Canvas 2D.
 */
const TAU = Math.PI * 2;

/** Deterministic 0..1 value for feather i and channel k (so every feather has its own habits, the same on every load). */
const rnd = (i, k) => { let x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

/**
 * Pure: where feather i is at time t. Every feather has its own orbit: its own direction (clockwise or not), speed,
 * radius, tilt of the orbit, size and tumble, so together they drift like stars rather than turning as one ring.
 * x/y are offsets from the orbit centre in units of the half-width / half-height.
 */
export function featherPose(i, n, t) {
  const dir = rnd(i, 1) < 0.5 ? -1 : 1, speed = 0.05 + 0.2 * rnd(i, 2), a = rnd(i, 3) * TAU + dir * speed * t;
  const R = 0.5 + 0.85 * rnd(i, 4), flat = 0.28 + 0.3 * rnd(i, 5), tilt = (rnd(i, 6) - 0.5) * 1.3, depth = Math.sin(a);
  const ex = Math.cos(a) * R * (1 + 0.06 * Math.sin(t * 0.7 + i)), ey = depth * R * flat;
  const size = 0.13 + 0.15 * rnd(i, 7);
  return {
    x: ex * Math.cos(tilt) - ey * Math.sin(tilt), y: ex * Math.sin(tilt) + ey * Math.cos(tilt) - 0.15 + 0.5 * (rnd(i, 8) - 0.5),
    depth,
    lean: (rnd(i, 9) - 0.5) * 2.4 + dir * t * (0.15 + 0.5 * rnd(i, 10)) + Math.sin(t * (0.8 + rnd(i, 11)) + i) * 0.25,   // each one tumbles its own way
    scale: size * (0.85 + 0.25 * depth), alpha: (0.55 + 0.4 * (depth * 0.5 + 0.5)) * (0.7 + 0.3 * Math.sin(t * (0.6 + rnd(i, 12)) + i)),   // and twinkles
    flip: rnd(i, 13) < 0.5,
  };
}

/** Paint one feather sprite (tip up, base at the bottom centre). */
export function paintFeather(w = 120, h = 340) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), cx = w / 2;
  const base = h - 8, eyeY = 78, rx = 27, ry = 40;
  const shaft = (y) => cx + Math.sin((y / h) * 2.4) * 5;                        // the shaft curves a little
  // soft halo
  const halo = g.createRadialGradient(cx, eyeY, 4, cx, eyeY, 72); halo.addColorStop(0, 'rgba(60,220,200,0.35)'); halo.addColorStop(1, 'rgba(60,220,200,0)');
  g.fillStyle = halo; g.fillRect(0, 0, w, 160);
  // barbs: long, fine, shimmering from bronze-gold at the base to green-teal near the eye
  let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 520; k++) {
    const u = k / 519, y = base - u * (base - 18), sx = shaft(y), side = k % 2 ? 1 : -1;
    const span = (0.22 + 0.78 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.86)) * (w / 2 - 4) * (u > 0.82 ? 0.9 : 1);
    const droop = (1 - u) * 16 + 4, ex = sx + side * span * (0.86 + r() * 0.14), ey = y - 10 - r() * 8 + droop * 0.2;
    const hue = u < 0.35 ? 42 + u * 120 : 84 + (u - 0.35) * 150, light = 30 + 26 * Math.sin(u * 3.1) + r() * 10;
    g.strokeStyle = `hsla(${hue},${70 + r() * 20}%,${light}%,${0.35 + r() * 0.45})`; g.lineWidth = 0.7 + r() * 0.5;
    g.beginPath(); g.moveTo(sx, y); g.quadraticCurveTo(sx + side * span * 0.5, y - 9 - r() * 4, ex, ey); g.stroke();
  }
  // the eye: gold-bronze surround, teal, deep blue, dark pupil with a bright highlight
  const ring = (rx2, ry2, col, dy = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(cx, eyeY + dy, rx2, ry2, 0, 0, TAU); g.fill(); };
  ring(rx + 8, ry + 8, 'rgba(70,150,70,0.55)'); ring(rx + 2, ry + 3, '#a97a2c'); ring(rx - 3, ry - 2, '#d9a63e'); ring(rx - 8, ry - 7, '#127e83');
  const grad = g.createRadialGradient(cx - 3, eyeY - 6, 2, cx, eyeY, ry - 10); grad.addColorStop(0, '#2fb7d6'); grad.addColorStop(0.5, '#1a55b8'); grad.addColorStop(1, '#0b1f6b');
  g.fillStyle = grad; g.beginPath(); g.ellipse(cx, eyeY, rx - 12, ry - 12, 0, 0, TAU); g.fill();
  ring(rx - 20, ry - 22, '#0b1038', 4);
  g.fillStyle = 'rgba(190,255,255,0.8)'; g.beginPath(); g.ellipse(cx - 5, eyeY - 8, 4, 7, -0.5, 0, TAU); g.fill();
  // shaft
  g.strokeStyle = '#d9c18a'; g.lineWidth = 1.6; g.beginPath(); for (let y = base; y >= eyeY + ry; y -= 4) { if (y === base) g.moveTo(shaft(y), y); else g.lineTo(shaft(y), y); } g.stroke();
  return c;
}

export function createFeathers() {
  const mk = (cls) => { const c = document.createElement('canvas'); c.className = cls; c.setAttribute('aria-hidden', 'true'); return c; };
  const back = mk('hero3d__feathers hero3d__feathers--back'), front = mk('hero3d__feathers hero3d__feathers--front');
  const bg = back.getContext('2d'), fg = front.getContext('2d');
  let sprite = null, W = 0, H = 0, dpr = 1, spec = { cx: 0, cy: 0, rx: 0, ry: 0, s: 1 };

  function resize(w, h, L) {
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = w; H = h;
    for (const c of [back, front]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = `${w}px`; c.style.height = `${h}px`; }
    const f = L.fig; spec = { cx: f.left + f.w * 0.5, cy: f.top + f.h * 0.5, rx: f.w * (L.wide ? 0.62 : 0.6), ry: f.h * 0.6, s: f.h / 600 };
  }
  /** t: seconds; opacity: 0..1 (fades with the figure); count: how many feathers. */
  function draw(t, opacity, count, par = { x: 0, y: 0 }) {
    sprite ||= paintFeather();
    for (const [g, cv] of [[bg, back], [fg, front]]) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); cv.style.opacity = opacity.toFixed(3); }
    if (opacity < 0.02) return;
    const list = Array.from({ length: count }, (_, i) => ({ i, p: featherPose(i, count, t) })).sort((a, b) => a.p.depth - b.p.depth);
    for (const { p } of list) {
      const g = p.depth < 0 ? bg : fg, S = spec.s * p.scale;
      const x = spec.cx + p.x * spec.rx + par.x * (1 + p.depth * 0.5), y = spec.cy + p.y * spec.ry * 0.9 + par.y * (1 + p.depth * 0.5);
      g.save(); g.translate(x, y); g.rotate(p.lean); g.scale(p.flip ? -S : S, S); g.globalAlpha = p.alpha;
      g.shadowColor = 'rgba(40,220,200,0.5)'; g.shadowBlur = 6;
      g.drawImage(sprite, -sprite.width / 2, -sprite.height + 10); g.restore();
    }
  }
  return { back, front, resize, draw, destroy() { back.remove(); front.remove(); } };
}
