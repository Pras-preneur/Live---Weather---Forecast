/**
 * Animated space background used on every page.
 * Layers (back to front): true black, three parallax star fields of white stars with twinkle, occasional
 * shooting stars (the smoke clouds are CSS layers above it, see tokens.css). Pure Canvas 2D, so it works without WebGL.
 *
 * Quality modes: 'full', 'low' (fewer stars, 30 fps) and 'static' (one frame, for prefers-reduced-motion).
 * It starts in 'low' on weak devices, drops to 'low' by itself if frames get slow, pauses when the tab is hidden,
 * and publishes the smoothed pointer as CSS variables --mx / --my (-1..1) for parallax elsewhere.
 */
import { LAYERS, starCount, shootingDelay, initialMode, makeWatchdog, normalizePointer } from './skyMath.js';

const TAU = Math.PI * 2;
const STAR_COLORS = ['#ffffff', '#ffffff', '#f4f6fa', '#e9edf5', '#fff6e6'];
const rnd = (a, b) => a + Math.random() * (b - a);

export function startSky(host, { saved = null, onModeChange = () => {} } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'sky__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) { canvas.remove(); return { destroy() {}, setMode() {}, setEnabled() {}, mode: () => 'none' }; }

  const rmQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const conn = navigator.connection;
  let mode = initialMode({
    saved, reducedMotion: !!rmQuery?.matches, saveData: !!conn?.saveData,
    cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory,
  });
  let enabled = true, destroyed = false, raf = 0, last = 0, t = 0, skip = false;
  let W = 0, H = 0, dpr = 1;
  let stars = [], shooters = [], nextShot = 0;
  const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
  const watchdog = makeWatchdog();
  const low = () => mode !== 'full';

  function buildStars() {
    stars = LAYERS.map((L) => Array.from({ length: starCount(W, H, L.density, low()) }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: rnd(...L.size), a: rnd(...L.alpha),
      tw: rnd(0.6, 2.2), ph: Math.random() * TAU, c: Math.random() < 0.07 ? STAR_COLORS[4] : STAR_COLORS[Math.floor(Math.random() * 4)],
    })));
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, low() ? 1 : 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    buildStars();
    if (mode === 'static' || !raf) draw(0);
  }

  function draw(dt) {
    t += dt;
    // smooth the pointer
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.2);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.2);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);   // true black

    // stars
    ctx.globalCompositeOperation = 'source-over';
    LAYERS.forEach((L, li) => {
      const px = -pointer.x * L.parallax, py = -pointer.y * L.parallax;
      for (const s of stars[li]) {
        s.x += L.speed * 60 * dt; if (s.x > W + 4) s.x = -4;
        const tw = 0.65 + 0.35 * Math.sin(t * s.tw + s.ph);
        ctx.globalAlpha = s.a * tw;
        ctx.fillStyle = s.c;
        const x = s.x + px, y = s.y + py;
        if (s.r > 1.1) { ctx.beginPath(); ctx.arc(x, y, s.r, 0, TAU); ctx.fill(); }
        else ctx.fillRect(x, y, s.r * 1.4, s.r * 1.4);
      }
    });

    // shooting stars
    if (mode !== 'static') {
      nextShot -= dt;
      if (nextShot <= 0) {
        shooters.push({ x: rnd(0.1, 0.9) * W, y: rnd(0, 0.4) * H, vx: rnd(520, 760), vy: rnd(160, 300), life: 0 });
        nextShot = shootingDelay(Math.random(), low());
      }
      shooters = shooters.filter((s) => s.life < 0.9);
      for (const s of shooters) {
        s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt;
        const k = 1 - s.life / 0.9, len = 90;
        const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx / 8, s.y - s.vy / 8);
        g.addColorStop(0, `rgba(255,255,255,${0.9 * k})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = 1; ctx.strokeStyle = g; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - (s.vx / Math.hypot(s.vx, s.vy)) * len, s.y - (s.vy / Math.hypot(s.vx, s.vy)) * len); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function publishPointer() {
    const r = document.documentElement.style;
    r.setProperty('--mx', pointer.x.toFixed(3));
    r.setProperty('--my', pointer.y.toFixed(3));
  }

  function frame(now) {
    raf = 0;
    if (destroyed || !enabled || document.hidden || mode === 'static') return;
    raf = requestAnimationFrame(frame);
    if (low()) { skip = !skip; if (skip) return; } // 30 fps in low-power mode
    const ms = last ? now - last : 16.7;
    last = now;
    draw(Math.min(ms, 50) / 1000);
    publishPointer();
    if (mode === 'full' && watchdog(ms)) setMode('low', false);
  }

  function run() {
    if (raf || destroyed || !enabled || document.hidden) return;
    if (mode === 'static') { draw(0); return; }
    last = 0; raf = requestAnimationFrame(frame);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  function setMode(next, remember = true) {
    if (next === mode) return;
    mode = next; stop(); resize(); run();
    onModeChange(mode, remember);
  }

  const onMove = (e) => { [pointer.tx, pointer.ty] = normalizePointer(e.clientX, e.clientY, window.innerWidth, window.innerHeight); };
  const onTilt = (e) => {
    if (e.gamma == null) return;
    pointer.tx = Math.max(-1, Math.min(1, e.gamma / 30)); pointer.ty = Math.max(-1, Math.min(1, (e.beta - 40) / 30));
  };
  const onVis = () => (document.hidden ? stop() : run());
  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(resize, 150); };
  const onRm = () => setMode(rmQuery.matches ? 'static' : (saved === '1' ? 'low' : 'full'), false);

  window.addEventListener('pointermove', onMove, { passive: true });
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    window.addEventListener('deviceorientation', onTilt, { passive: true });
  }
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  rmQuery?.addEventListener?.('change', onRm);
  nextShot = rnd(3, 7);
  resize();
  run();

  return {
    mode: () => mode,
    setMode: (m) => setMode(m, true),
    /** Pause everything (used in the light theme, where the sky is hidden). */
    setEnabled(on) { enabled = on; canvas.style.display = on ? '' : 'none'; on ? run() : stop(); },
    destroy() {
      destroyed = true; stop();
      window.removeEventListener('pointermove', onMove); window.removeEventListener('deviceorientation', onTilt);
      window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis);
      rmQuery?.removeEventListener?.('change', onRm); canvas.remove();
    },
  };
}
