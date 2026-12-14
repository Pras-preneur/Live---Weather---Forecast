/**
 * Scene 0 – the loading intro (reference C).
 * A black screen with a rotating point-cloud Earth inside a wireframe bounding box, numeric HUD columns, ID tags on
 * Indian city nodes (electric blue), a waveform strip and a percentage counter. The cloud starts scattered and
 * resolves as REAL progress rises (fonts, media, session, interface), spinning until India faces the camera.
 * Glitch slices and blue block flashes punctuate it in short stepped bursts. When everything is ready the cloud
 * overexposes to white, then the screen wipes away in horizontal strips to reveal the app.
 * Plays once per session, 3.2 s minimum / 7 s maximum, with a Skip control. Reduced motion: calm bar + cross-fade.
 * Canvas 2D only (no dependencies). Pure helpers are exported for tests.
 */
import { WORLD_LAND, INDIA_RINGS, CITIES } from '../data/landData.js';
import { pointInPolygon, INDIA_BBOX, DEG } from '../utils/geo.js';
import { TIERS } from '../three/quality.js';

const KEY = 'wip.intro';
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const introSeen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } };
const markSeen = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ } };
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ------------------------------------------------------------------ pure helpers */

/** Evenly spread points on a sphere → [{lon, lat}] in degrees. */
export function fibonacciSphere(n) {
  const ga = Math.PI * (3 - Math.sqrt(5)), out = new Array(n);
  for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n; out[i] = { lat: Math.asin(y) / DEG, lon: ((((i * ga) / DEG) % 360) + 540) % 360 - 180 }; }
  return out;
}
/** Land test against a 360×180 one-byte mask (row 0 = +90° latitude). */
export const isLand = (mask, lon, lat) => mask[clamp(Math.floor(90 - lat), 0, 179) * 360 + clamp(Math.floor(lon + 180), 0, 359)] > 127;
export function pointIsIndia(lon, lat) {
  const [x0, y0, x1, y1] = INDIA_BBOX;
  return lon >= x0 && lon <= x1 && lat >= y0 && lat <= y1 && INDIA_RINGS.some((r) => pointInPolygon([lon, lat], [r]));
}
/** Land points only, tagged with an India flag and a random scatter vector. */
export function buildCloud(mask, count, seed = 3) {
  const r = rng(seed), pts = [];
  for (const { lon, lat } of fibonacciSphere(count * 4)) {
    if (pts.length >= count) break;
    if (!isLand(mask, lon, lat)) continue;
    const a = r() * TAU, b = Math.acos(2 * r() - 1), m = 0.5 + r();
    pts.push({ lon, lat, india: pointIsIndia(lon, lat), sx: Math.sin(b) * Math.cos(a) * m, sy: Math.cos(b) * m, sz: Math.sin(b) * Math.sin(a) * m, ph: r() * TAU, sz1: 0.9 + r() * 0.9 });
  }
  return pts;
}
/** lon/lat (deg) → screen. `yaw` spins the globe, `pitch` tilts it (rad). Returns {x, y, z} with z>0 facing the camera. */
export function projectPoint(lonDeg, latDeg, yaw, pitch, cx, cy, R, scatter = null, k = 0) {
  const lon = lonDeg * DEG + yaw, lat = latDeg * DEG;
  let x = Math.cos(lat) * Math.sin(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.cos(lon);
  if (scatter) { x += scatter.sx * k; y += scatter.sy * k; z += scatter.sz * k; }
  const cp = Math.cos(pitch), sp = Math.sin(pitch), y2 = y * cp - z * sp, z2 = y * sp + z * cp;
  return { x: cx + x * R, y: cy - y2 * R, z: z2 };
}
/** Deterministic glitch bursts for a moment in time: horizontal slices that jump sideways + blue block flashes. */
export function glitchPlan(t, intensity, W, H, seed = 9) {
  const bucket = Math.floor(t / 0.12), r = rng(bucket * 7919 + seed), none = { slices: [], blocks: [] };
  if (intensity <= 0 || r() > clamp(intensity * 0.4)) return none;
  const slices = Array.from({ length: 2 + Math.floor(r() * 4) }, () => ({ y: r() * H, h: 6 + r() * H * 0.1, dx: (r() - 0.5) * W * 0.09 * (1 + intensity) }));
  const blocks = r() < intensity * 0.22 ? [{ x: r() * W * 0.7, y: r() * H * 0.8, w: W * (0.04 + r() * 0.12), h: H * (0.08 + r() * 0.35), a: 0.55 + r() * 0.4 }] : [];
  return { slices, blocks };
}
/** Real progress from weighted tasks. */
export function createProgress() {
  const tasks = [];
  return {
    add(label, weight = 1) { const t = { label, weight, done: false }; tasks.push(t); return { done() { t.done = true; }, task: t }; },
    value() { const w = tasks.reduce((s, t) => s + t.weight, 0); return w ? tasks.reduce((s, t) => s + (t.done ? t.weight : 0), 0) / w : 0; },
    current() { return tasks.find((t) => !t.done)?.label || 'READY'; },
    get count() { return tasks.length; },
  };
}
/** What progress to SHOW: follows the real value but cannot outrun the clock (so the scan is always seen) and eases. */
export function shownProgress(prev, real, elapsed, dt, { minSec = 3.2, maxSec = 7 } = {}) {
  const clock = clamp(elapsed / minSec);
  const target = elapsed >= maxSec ? 1 : Math.min(real, clock);
  return clamp(prev + (target - prev) * Math.min(1, dt * 3.5));
}
/** Pixel budget by quality tier. */
export const cloudSize = (tier = 'high', w = 1366) => Math.round(({ low: 1800, medium: 3600, high: 6000, ultra: 9000 }[tier] || 6000) * (w < 700 ? 0.6 : 1));

/* ------------------------------------------------------------------ the scene */

function landMask() {
  const c = document.createElement('canvas'); c.width = 360; c.height = 180;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 360, 180); g.fillStyle = '#fff';
  for (const ring of Object.values(WORLD_LAND)) { g.beginPath(); ring.forEach(([lon, lat], i) => { const x = lon + 180, y = 90 - lat; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); g.fill(); }
  const d = g.getImageData(0, 0, 360, 180).data, m = new Uint8Array(360 * 180);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4];
  return m;
}

export function playPreloader({ reduced = false, tier = 'high' } = {}) {
  const root = document.documentElement;
  if (introSeen()) { root.dataset.intro = 'done'; return { done: Promise.resolve(), task: () => ({ done() {} }), track: (_l, _w, p) => p }; }
  root.dataset.intro = 'playing';
  const progress = createProgress();
  let resolveDone; const done = new Promise((r) => { resolveDone = r; });

  const el = document.createElement('div'); el.className = 'pre'; el.setAttribute('role', 'progressbar'); el.setAttribute('aria-label', 'Loading Prepared India'); el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100'); el.setAttribute('aria-valuenow', '0');
  const canvas = document.createElement('canvas'); canvas.className = 'pre__cv';
  const skip = document.createElement('button'); skip.type = 'button'; skip.className = 'pre__skip'; skip.textContent = 'Skip';
  const calm = document.createElement('div'); calm.className = 'pre__calm';
  const calmBrand = document.createElement('div'); calmBrand.className = 'pre__brand'; calmBrand.textContent = 'Prepared India';
  const calmBar = document.createElement('div'); calmBar.className = 'pre__bar'; calmBar.append(document.createElement('i'));
  calm.append(calmBrand, calmBar);
  el.append(reduced ? calm : canvas, skip); document.body.append(el);
  skip.focus({ preventScroll: true });

  const api = {
    done,
    /** Register a unit of real work; call .done() when it finishes. */
    task: (label, weight = 1) => progress.add(label, weight),
    /** Register a promise as a task (failures still count as finished: a slow font must not block the app). */
    track(label, weight, promise) { const t = progress.add(label, weight); Promise.resolve(promise).catch(() => null).finally(() => t.done()); return promise; },
  };

  let W = 0, H = 0, dpr = 1, raf = 0, destroyed = false, t0 = 0, last = 0;
  let phase = 'scan', phaseT = 0, shown = 0, force = false, mask = null, cloud = [], buf = null, bctx = null, ctx = null, hex = [], hexAt = -1;
  const t0wall = performance.now();

  function finish() {
    if (destroyed) return; destroyed = true; cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('keydown', onKey);
    el.remove(); root.dataset.intro = 'done'; markSeen(); document.dispatchEvent(new CustomEvent('intro:done')); resolveDone();
  }
  const onKey = (e) => { if (e.key === 'Escape') skipNow(); };
  function skipNow() { if (reduced) return fadeOut(); force = true; if (phase === 'scan') { phase = 'flash'; phaseT = 0.25; } }
  function fadeOut() { el.style.transition = 'opacity .45s ease'; el.style.opacity = '0'; setTimeout(finish, 480); }
  skip.addEventListener('click', skipNow); addEventListener('keydown', onKey);

  function setPct(p) { const v = Math.round(p * 100); if (String(v) !== el.getAttribute('aria-valuenow')) el.setAttribute('aria-valuenow', String(v)); }

  /* ---- reduced motion: just a calm bar, then a cross-fade */
  if (reduced) {
    const tick = () => {
      if (destroyed) return;
      const elapsed = (performance.now() - t0wall) / 1000;
      shown = shownProgress(shown, force ? 1 : progress.value(), elapsed, 0.05, { minSec: 1, maxSec: 5 });
      calmBar.firstChild.style.transform = `scaleX(${shown})`; setPct(shown);
      if (shown >= 0.995 && progress.count) return void fadeOut();
      setTimeout(tick, 50);
    };
    tick(); return api;
  }

  ctx = canvas.getContext('2d');
  function resize() { dpr = Math.min(1.5, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); buf = document.createElement('canvas'); buf.width = canvas.width; buf.height = canvas.height; bctx = buf.getContext('2d'); }
  resize(); addEventListener('resize', resize);
  try { mask = landMask(); cloud = buildCloud(mask, cloudSize(tier, innerWidth)); } catch { cloud = []; }
  const cities = CITIES.slice(0, 6).map(([name, lat, lon]) => ({ name, lat, lon }));
  const GOLD = '255,200,110', WHITE = '232,238,255', BLUE = '61,77,255';

  function scene(g, t, p, flash) {
    const cx = W * 0.5, cy = H * 0.46, R = Math.min(W, H * 0.9) * 0.27;
    const resolve = smooth(0.02, 0.98, p), k = (1 - resolve) ** 2 * 1.4;
    const yaw = -79.5 * DEG + (1 - resolve) ** 1.6 * TAU * 0.85 + Math.sin(t * 0.5) * 0.02, pitch = 22.5 * DEG * resolve + 0.3 * (1 - resolve);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    // faint grid floor lines (reference C's measurement grid)
    g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1; g.beginPath(); for (let x = W % 60; x < W; x += 60) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = H % 60; y < H; y += 60) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    // wireframe bounding box, turning on its own axis
    const bs = R * 1.32, ang = t * 0.25 + 0.6, bp = 0.38;
    const V = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => { const rx = x * Math.cos(ang) + z * Math.sin(ang), rz = -x * Math.sin(ang) + z * Math.cos(ang), ry = y * Math.cos(bp) - rz * Math.sin(bp); return [cx + rx * bs, cy - ry * bs * 1.12]; })));
    g.strokeStyle = 'rgba(255,255,255,.2)'; g.beginPath();
    for (let i = 0; i < 8; i++) for (const j of [1, 2, 4]) if (!(i & j)) { g.moveTo(V[i][0], V[i][1]); g.lineTo(V[i | j][0], V[i | j][1]); }
    g.stroke();
    // the point cloud (batched by colour and brightness)
    g.globalCompositeOperation = 'lighter';
    const buckets = new Map(), nodes = [];
    for (const q of cloud) {
      const j = Math.sin(t * 2 + q.ph) * 0.012 * (1 - resolve);
      const s = projectPoint(q.lon, q.lat, yaw, pitch, cx, cy, R, q, k + j);
      const face = Math.max(0, s.z), a = (0.1 + 0.9 * face ** 0.8) * (0.35 + 0.65 * resolve) + flash * 0.5;
      const lvl = Math.min(5, Math.floor(a * 6)), key = (q.india && resolve > 0.6 ? 'g' : 'w') + lvl, arr = buckets.get(key) || []; arr.push(s.x, s.y, q.sz1); buckets.set(key, arr);
    }
    for (const [key, arr] of buckets) {
      const lvl = +key.slice(1), a = Math.min(1, (lvl + 0.5) / 6 + flash * 0.4); g.fillStyle = `rgba(${key[0] === 'g' ? GOLD : WHITE},${a})`;
      const grow = 1 + flash * 2.2; for (let i = 0; i < arr.length; i += 3) g.fillRect(arr[i], arr[i + 1], arr[i + 2] * grow, arr[i + 2] * grow);
    }
    g.globalCompositeOperation = 'source-over';
    // city nodes: electric-blue blobs with ID tags and leader lines
    if (resolve > 0.4 && flash < 0.5) {
      g.font = '10px "JetBrains Mono", ui-monospace, monospace'; g.textBaseline = 'middle';
      // place nodes first, then give each side its labels in top-to-bottom order so leader lines never cross
      const placed = [];
      cities.forEach((c, i) => { const s = projectPoint(c.lon, c.lat, yaw, pitch, cx, cy, R); const on = smooth(0.4 + i * 0.05, 0.7 + i * 0.05, resolve); if (s.z >= 0.15 && on > 0.02) placed.push({ c, i, s, on, left: s.x < cx }); });
      for (const side of [true, false]) {
        placed.filter((n) => n.left === side).sort((a, b) => a.s.y - b.s.y).forEach((n, slot) => {
          const { c, i, s, on, left } = n, lx = left ? W * 0.08 : W * 0.92, ly = H * 0.2 + slot * (H * 0.09) + (left ? 0 : H * 0.045), ex = left ? cx - R * 1.45 : cx + R * 1.45;
          g.fillStyle = `rgba(${BLUE},${0.9 * on})`; g.shadowColor = `rgb(${BLUE})`; g.shadowBlur = 14 * on; g.beginPath(); g.ellipse(s.x, s.y, 4.5 * on, 6.5 * on, -0.3, 0, TAU); g.fill(); g.shadowBlur = 0;
          g.strokeStyle = `rgba(255,255,255,${0.55 * on})`; g.lineWidth = 1; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(ex, ly); g.lineTo(lx, ly); g.stroke();
          g.fillStyle = `rgba(255,255,255,${0.9 * on})`; g.textAlign = left ? 'left' : 'right'; g.fillText(`#${c.name.slice(0, 3).toUpperCase()}-${String(1000 + i * 137 + Math.floor(t * 3) % 7)}`, lx, ly - 9);
        });
      }
    }
    // HUD: hex columns (top-left), brand (top-right), counter + task (bottom-left), waveform (bottom-right), progress hairline
    g.font = '10px "JetBrains Mono", ui-monospace, monospace'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(255,255,255,.55)';
    const hx = Math.floor(t * 8); if (hx !== hexAt) { hexAt = hx; const r = rng(hx); hex = Array.from({ length: 6 }, () => `0x${Math.floor(r() * 65535).toString(16).toUpperCase().padStart(4, '0')} ${Math.floor(r() * 99999999).toString().padStart(8, '0')}`); }
    hex.forEach((s, i) => g.fillText(s, 20, 34 + i * 14));
    g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('PREPARED INDIA', W - 20, 34); g.fillStyle = 'rgba(255,255,255,.45)'; g.fillText('WEATHER IMPACT SCAN', W - 20, 48);
    g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText(progress.current().toUpperCase() + (flash > 0 ? '' : '…'), 20, H - 100);
    g.fillStyle = '#fff'; g.font = `600 ${Math.round(clamp(W * 0.07, 40, 76))}px "Space Grotesk", "Inter", system-ui, sans-serif`; g.fillText(`${String(Math.floor(p * 100)).padStart(3, '0')}%`, 18, H - 24);
    const wx = W - 200, wy = H - 62; g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.strokeRect(wx, wy, 180, 40);
    g.strokeStyle = `rgba(255,255,255,.9)`; g.beginPath();
    for (let i = 0; i <= 90; i++) { const u = i / 90, amp = (0.2 + 0.8 * Math.abs(Math.sin(t * 1.3 + u * 7))) * (0.3 + 0.7 * resolve) * 15, y = wy + 20 + Math.sin(u * 40 + t * 9) * amp * Math.sin(u * 3.1 + t); if (i) g.lineTo(wx + u * 180, y); else g.moveTo(wx, y); }
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, H - 3, W, 3); const bg = g.createLinearGradient(0, 0, W, 0); bg.addColorStop(0, '#3d4dff'); bg.addColorStop(1, '#ffc86e'); g.fillStyle = bg; g.fillRect(0, H - 3, W * p, 3);
    // overexposure on the flash (the white solid of reference C)
    if (flash > 0) { const rg = g.createRadialGradient(cx, cy, 0, cx, cy, R * (1.2 + flash * 1.6)); rg.addColorStop(0, `rgba(255,255,255,${0.95 * flash})`); rg.addColorStop(0.5, `rgba(190,205,255,${0.5 * flash})`); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.globalCompositeOperation = 'lighter'; g.fillStyle = rg; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  }

  function frame(now) {
    if (destroyed) return; raf = requestAnimationFrame(frame);
    if (!t0) t0 = now; const t = (now - t0) / 1000, dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    if (phase === 'scan') {
      shown = shownProgress(shown, force ? 1 : progress.value(), t, dt);
      if (shown > 0.995 && progress.count) { shown = 1; phase = 'flash'; phaseT = 0; }
    } else phaseT += dt;
    setPct(shown);
    const flash = phase === 'flash' ? smooth(0, 1, phaseT / 0.35) * (1 - smooth(0.75, 1, phaseT / 0.45)) : phase === 'wipe' ? 0 : 0;
    try { scene(bctx, t, shown, flash); } catch { /* a drawing problem must never block the app */ }
    if (phase === 'flash' && phaseT >= 0.45) { phase = 'wipe'; phaseT = 0; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    const inten = phase === 'scan' ? 0.2 + 0.55 * smooth(0.15, 0.55, shown) * (1 - smooth(0.85, 1, shown)) : phase === 'flash' ? 1.1 : 0.9;
    const gp = TIERS[tier] && tier === 'low' ? { slices: [], blocks: [] } : glitchPlan(t, inten, canvas.width, canvas.height);
    if (phase !== 'wipe') {
      ctx.drawImage(buf, 0, 0);
      for (const s of gp.slices) { ctx.clearRect(0, s.y, canvas.width, s.h); ctx.drawImage(buf, 0, s.y, canvas.width, s.h, s.dx, s.y, canvas.width, s.h); }
      for (const b of gp.blocks) { ctx.fillStyle = `rgba(61,77,255,${b.a})`; ctx.fillRect(b.x, b.y, b.w, b.h); }
    } else {
      // wipe: 16 strips slide away in staggered order (left / right alternately), revealing the app
      const n = 16, sh = canvas.height / n, wp = phaseT / 0.9;
      for (let i = 0; i < n; i++) {
        const u = clamp((wp - (i % 2 ? i * 0.03 : (n - i) * 0.03) * 0.9) / 0.55), e = u * u * u, dx = (i % 2 ? 1 : -1) * e * canvas.width;
        if (u >= 1) continue; ctx.globalAlpha = 1 - u * 0.6; ctx.drawImage(buf, 0, i * sh, canvas.width, sh, dx, i * sh, canvas.width, sh);
        if (u > 0 && u < 0.7) { ctx.globalAlpha = 0.9; ctx.fillStyle = '#3d4dff'; ctx.fillRect(dx > 0 ? dx - 6 * dpr : dx + canvas.width, i * sh, 6 * dpr, sh); }
      }
      ctx.globalAlpha = 1; if (wp >= 1.05) finish();
    }
    // never wait forever
    if (t > 8 && phase === 'scan') { force = true; }
  }
  raf = requestAnimationFrame(frame);
  return api;
}

/** Resolves once the intro is gone (immediately when it never played). */
export function afterPreloader() {
  const d = document.documentElement.dataset.intro;
  return d === 'done' || !d ? Promise.resolve() : new Promise((res) => document.addEventListener('intro:done', res, { once: true }));
}
