/**
 * Warp-speed starfield for the sign-in scene. Stars fly out of the centre; at rest they drift slowly, and boost()
 * accelerates them to hyperspace with a flash, then resolves so the caller can navigate.
 * Canvas 2D. In reduced-motion mode nothing flies: boost() just resolves after a short fade.
 */
const TAU = Math.PI * 2;

export function startWarp(canvas, { reduced = false, low = false } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { boost: () => Promise.resolve(), destroy() {} };
  let W = 0, H = 0, dpr = 1, raf = 0, last = 0;
  let speed = 0.22, target = 0.22, flash = 0, destroyed = false;
  const N = low ? 110 : 240;
  const stars = Array.from({ length: N }, () => spawn(true));

  function spawn(anywhere) {
    return { a: Math.random() * TAU, d: anywhere ? Math.random() : 0.02, v: 0.25 + Math.random() * 0.9, h: Math.random() < 0.15 ? 45 : 205 + Math.random() * 25 };
  }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = canvas.clientWidth || window.innerWidth; H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    if (reduced) draw(0);
  }

  function draw(dt) {
    speed += (target - speed) * Math.min(1, dt * 3.5);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, R = Math.hypot(cx, cy);
    ctx.lineCap = 'round';
    for (const s of stars) {
      const d0 = s.d;
      s.d += dt * s.v * speed * (0.35 + s.d * 1.6);
      if (s.d > 1.05) Object.assign(s, spawn(false));
      const r0 = d0 * R, r1 = s.d * R, c = Math.cos(s.a), n = Math.sin(s.a);
      const trail = Math.min(r1 - r0 + speed * 10 * s.d, R * 0.5);
      const alpha = Math.min(1, s.d * 1.8) * (0.5 + Math.min(speed, 1.5) * 0.3);
      ctx.strokeStyle = `hsla(${s.h},90%,${78 + s.d * 20}%,${alpha})`;
      ctx.lineWidth = 0.6 + s.d * (1.2 + speed * 0.5);
      ctx.beginPath(); ctx.moveTo(cx + c * (r1 - trail), cy + n * (r1 - trail)); ctx.lineTo(cx + c * r1, cy + n * r1); ctx.stroke();
    }
    if (flash > 0) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * (0.25 + flash * 0.9));
      g.addColorStop(0, `rgba(220,245,255,${Math.min(0.95, flash)})`); g.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  }
  function frame(now) {
    raf = 0; if (destroyed || document.hidden) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - (last || now)) / 1000, 0.05); last = now;
    draw(dt);
  }
  const onVis = () => { if (!document.hidden && !raf && !reduced && !destroyed) { last = 0; raf = requestAnimationFrame(frame); } };

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVis);
  resize();
  if (!reduced) raf = requestAnimationFrame(frame);

  return {
    /** Fly into hyperspace. Resolves when the screen is white enough to switch pages. */
    boost(ms = 950) {
      if (reduced) { canvas.style.transition = 'opacity .2s'; canvas.style.opacity = '0.6'; return new Promise((r) => setTimeout(r, 200)); }
      target = 7;
      return new Promise((resolve) => {
        const t0 = performance.now();
        const tick = () => {
          const k = Math.min(1, (performance.now() - t0) / ms);
          flash = k < 0.55 ? 0 : (k - 0.55) / 0.45;
          if (k >= 1 || destroyed) return resolve();
          requestAnimationFrame(tick);
        };
        tick();
      });
    },
    destroy() { destroyed = true; cancelAnimationFrame(raf); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', onVis); },
  };
}
