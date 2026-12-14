/**
 * Login → Home transition (reference D): the panel is pulled into a black hole through a tunnel of code.
 * 0–0.35: the space darkens and code streams (monospace glyphs on rays) fan toward the hole.
 * 0.35–0.75: exponential acceleration; glyphs stretch into streaks, then into radial spokes; the hole, ringed with
 * amber plasma, drifts to the centre and grows. 0.75–1: the plunge: plasma swirls fill the screen.
 * At that moment `onCovered` runs (the route change), then the overlay fades off the new page.
 * Canvas 2D only. `tunnelState` is a pure function of time (exported for tests).
 */
import { expoIn, power3In, power3Out, lerp, clamp } from '../animations/motion.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const COVER_AT = 1.5, FADE_OUT = 0.75;
const WORDS = ['function', 'const', 'return', 'rainfall', 'flood', 'heatwave', 'cyclone', 'alert', 'await', 'forecast', 'IMD', 'NDMA', 'risk', 'safe', 'map', 'async', '=>', '{}', '();', '0x3F2A'];

/** The tunnel at time t (seconds since start) for a W×H screen. */
export function tunnelState(t, W, H) {
  const u = clamp(t / COVER_AT), big = Math.max(W, H), e = expoIn(u);
  return {
    u, e,
    holeR: lerp(0.035, 1.55, e) * big * 0.5,
    cx: lerp(W * 0.36, W * 0.5, smooth(0, 1, u)), cy: lerp(H * 0.42, H * 0.5, smooth(0, 1, u)),
    stretch: 1 + 10 * power3In(u), flow: 0.12 + 5 * e,
    dark: smooth(0, 0.3, u), spokes: smooth(0.35, 0.75, u), plunge: smooth(0.78, 1, u),
    fadeOut: t <= COVER_AT ? 0 : clamp((t - COVER_AT) / FADE_OUT),
  };
}
/** Backing-store scale: full device resolution on capable tiers (the old 1.5 cap upscaled and softened everything on 2x screens). */
export const tunnelDpr = (tier, dev = 1) => Math.max(1, Math.min(tier === 'low' ? 1 : tier === 'medium' ? 1.5 : 2, dev || 1));
/** Doppler beaming: the side of the disk moving toward us (angle 0 = left) is bright, the receding side dim. 0.25..1 */
export const dopplerAlpha = (ang) => 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(ang)) ** 1.6;
/** Keplerian angular speed: inner orbits run much faster than outer ones. */
export const orbitSpeed = (rOverR) => 2.2 * Math.pow(Math.max(1, rOverR), -1.5);
/** Where the hole is at the start (the login panel is pulled toward it). */
export const holeStart = (W, H) => ({ x: W * 0.36, y: H * 0.42 });

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

/** Run the transition. Resolves when the overlay is gone. */
export function playTunnel({ reduced = false, tier = 'high', onCovered = () => {} } = {}) {
  const el = document.createElement('div'); el.className = 'tunnel'; el.setAttribute('aria-hidden', 'true');
  const cv = document.createElement('canvas'); el.append(cv); document.body.append(el);
  const finishP = new Promise((resolve) => {
    if (reduced) {                                                           // quick fade through black
      el.style.background = '#000'; el.style.opacity = '0'; el.style.transition = 'opacity .22s ease';
      requestAnimationFrame(() => { el.style.opacity = '1'; });
      setTimeout(() => { onCovered(); el.style.transition = 'opacity .5s ease'; el.style.opacity = '0'; setTimeout(() => { el.remove(); resolve(); }, 540); }, 260);
      return;
    }
    const g = cv.getContext('2d'), dpr = tunnelDpr(tier, window.devicePixelRatio), W = innerWidth, H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const N = tier === 'low' ? 34 : tier === 'medium' ? 52 : 76, K = tier === 'low' ? 9 : 13, r = rng(17);
    const rays = Array.from({ length: N }, (_, i) => ({ a: (i / N) * TAU + (r() - 0.5) * 0.05, off: r(), txt: Array.from({ length: K }, () => WORDS[Math.floor(r() * WORDS.length)]), sp: 0.7 + r() * 0.6 }));
    let t0 = 0, covered = false, raf = 0, last = 0, phase = 0;
    const draw = (now) => {
      if (!t0) t0 = now;
      const t = (now - t0) / 1000, dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
      const s = tunnelState(t, W, H), maxR = Math.hypot(W, H);
      phase += dt * s.flow;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = true;
      g.fillStyle = `rgba(0,0,0,${s.dark})`; g.fillRect(0, 0, W, H);
      // code streams on rays, flowing toward the hole
      g.textBaseline = 'middle'; g.textAlign = 'left';
      for (const ray of rays) {
        g.save(); g.translate(s.cx, s.cy); g.rotate(ray.a);
        for (let k = 0; k < K; k++) {
          const d = (((k / K + ray.off - phase * 0.05 * ray.sp) % 1) + 1) % 1, rad = s.holeR * 1.04 + (maxR - s.holeR) * d ** 1.8;
          const size = 7 + 22 * (rad / maxR), al = Math.min(1, d * 5) * (0.95 - 0.55 * s.plunge) * s.dark;
          if (rad > maxR * 1.05 || al <= 0.02) continue;
          g.save(); g.translate(rad, 0); g.scale(s.stretch * (0.25 + rad / maxR), 1 - 0.65 * s.spokes);
          g.font = `500 ${size.toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
          g.fillStyle = `rgba(235,240,255,${al})`; g.fillText(ray.txt[k], 0, 0); g.restore();
        }
        g.restore();
      }
      // ---- the black hole, drawn as thin crisp strokes (no wide soft bands): back half of the disk, lensed halo, shadow, front half, photon ring
      const R = s.holeR, TILT = -0.2, FLAT = 0.26 + 0.1 * s.u, vis = clamp(s.dark * 1.4) * (1 - 0.85 * s.plunge);
      const disk = (front) => {
        const DN = tier === 'low' ? 18 : 34;
        for (let i = 0; i < DN; i++) {
          const k = i / (DN - 1), rr = R * (1.22 + 2.4 * k ** 1.3), w = Math.max(1, R * 0.012 + 0.6), sp = orbitSpeed(rr / R), base = t * sp + i * 2.399;
          const heat = 1 - k;                                              // white-hot inside, deep red outside
          const col = `${255},${Math.round(120 + 120 * heat)},${Math.round(30 + 150 * heat * heat)}`;
          g.save(); g.translate(s.cx, s.cy); g.rotate(TILT);
          for (let seg = 0; seg < 8; seg++) {                               // 8 arcs per orbit so beaming varies smoothly around it
            const a0 = base + seg * (TAU / 8), a1 = a0 + TAU / 8 * 0.8, mid = (a0 + a1) / 2, sy = Math.sin(mid);
            if ((sy >= 0) !== front) continue;
            g.strokeStyle = `rgba(${col},${(dopplerAlpha(mid) * (0.28 + 0.5 * heat) * vis).toFixed(3)})`; g.lineWidth = w;
            g.beginPath(); g.ellipse(0, 0, rr, rr * FLAT, 0, a0, a1); g.stroke();
          }
          g.restore();
        }
      };
      g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      // soft heat glow under everything (one gradient, low alpha: it lifts the disk off the dark without smearing it)
      { const gl = g.createRadialGradient(s.cx, s.cy, R, s.cx, s.cy, R * 3.8); gl.addColorStop(0, `rgba(255,150,60,${0.28 * vis})`); gl.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = gl; g.beginPath(); g.arc(s.cx, s.cy, R * 3.8, 0, TAU); g.fill(); }
      disk(false);
      // lensed image of the far side of the disk: thin arcs bent over the top and under the bottom of the hole
      for (let i = 0; i < 9; i++) { const rr = R * (1.04 + i * 0.075), al = (0.5 - i * 0.045) * vis; g.strokeStyle = `rgba(255,${190 - i * 8},${110 - i * 6},${al.toFixed(3)})`; g.lineWidth = Math.max(1, R * 0.01 + 0.5); g.beginPath(); g.arc(s.cx, s.cy, rr, 0, TAU); g.stroke(); }
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#000'; g.beginPath(); g.arc(s.cx, s.cy, R, 0, TAU); g.fill();      // the shadow
      g.globalCompositeOperation = 'lighter';
      disk(true);
      // photon ring with a faint chromatic fringe
      for (const [dx, col] of [[-1.2, '255,70,60'], [1.2, '70,120,255'], [0, '255,246,225']]) { g.strokeStyle = `rgba(${col},${((dx ? 0.35 : 0.95) * vis).toFixed(3)})`; g.lineWidth = dx ? 1 : Math.max(1.3, R * 0.014); g.beginPath(); g.arc(s.cx + dx, s.cy, R * 1.005, 0, TAU); g.stroke(); }
      g.globalCompositeOperation = 'source-over';
      // plunge: thin spiralling streaks pour into the centre, then everything goes to black
      if (s.plunge > 0) {
        g.globalCompositeOperation = 'lighter'; g.lineWidth = 1.2;
        const SN = tier === 'low' ? 70 : 150;
        for (let i = 0; i < SN; i++) {
          const a = (i / SN) * TAU * 3.7 + t * 0.9, r0 = maxR * (0.06 + 0.5 * ((i * 0.618) % 1)), r1 = r0 + maxR * 0.5 * s.plunge, tw = 0.5 * s.plunge;
          g.strokeStyle = `rgba(255,${150 + (i % 5) * 18},${70 + (i % 7) * 12},${(0.35 * s.plunge * (0.4 + ((i * 0.37) % 0.6))).toFixed(3)})`;
          g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); g.quadraticCurveTo(W / 2 + Math.cos(a + tw * 0.5) * (r0 + r1) / 2, H / 2 + Math.sin(a + tw * 0.5) * (r0 + r1) / 2, W / 2 + Math.cos(a + tw) * r1, H / 2 + Math.sin(a + tw) * r1); g.stroke();
        }
        g.globalCompositeOperation = 'source-over';
      }
      { const cover = smooth(0.86, 1, s.u); if (cover > 0) { g.fillStyle = `rgba(0,0,0,${cover})`; g.fillRect(0, 0, W, H); } }   // fully opaque by the time the route changes
      // film grain keeps big dark gradients from banding or looking smeared
      if (tier !== 'low') { g.fillStyle = 'rgba(255,255,255,0.05)'; for (let i = 0; i < 90; i++) g.fillRect(Math.random() * W, Math.random() * H, 1, 1); }
      if (!covered && t >= COVER_AT) { covered = true; g.fillStyle = '#000'; try { onCovered(); } catch { /* the route change must not break the transition */ } }
      el.style.opacity = String(1 - s.fadeOut);
      if (s.fadeOut >= 1) { el.remove(); resolve(); return; }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    setTimeout(() => { cancelAnimationFrame(raf); if (!covered) onCovered(); el.remove(); resolve(); }, 6000);   // safety net
  });
  return finishP;
}
