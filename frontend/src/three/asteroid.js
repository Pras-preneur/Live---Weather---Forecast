/**
 * Scene 1 / 2 – the asteroid.
 * A rocky, displaced-noise body shaded per pixel (height-map normals, rim light, glowing crack seams) and a
 * particle layer for the dust trail, the blast debris and the shockwave. Plain 2D canvas, no dependencies.
 * Pure helpers (noise, maps, silhouette, shading) are exported for tests.
 */
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

function hash3(x, y, z) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
/** Smooth 3-D value noise in 0..1. */
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const c = (a, b, d) => hash3(xi + a, yi + b, zi + d);
  return lerp(lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v), lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const fbm = (x, y, z, o = 4) => { let a = 0.5, s = 0, f = 1; for (let i = 0; i < o; i++) { s += a * noise3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return s; };

export const MAP_W = 256, MAP_H = 128;
let MAPS = null;
/** Equirectangular height, albedo and crack-ridge maps (seamless because they are sampled on the sphere). */
export function asteroidMaps() {
  if (MAPS) return MAPS;
  const height = new Float32Array(MAP_W * MAP_H), albedo = new Float32Array(MAP_W * MAP_H), ridge = new Float32Array(MAP_W * MAP_H);
  const craters = Array.from({ length: 16 }, (_, i) => { const a = hash3(i, 1, 7) * TAU, b = Math.asin(hash3(i, 2, 7) * 2 - 1); return { x: Math.cos(b) * Math.cos(a), y: Math.sin(b), z: Math.cos(b) * Math.sin(a), r: 0.12 + hash3(i, 3, 7) * 0.2 }; });
  for (let j = 0; j < MAP_H; j++) for (let i = 0; i < MAP_W; i++) {
    const lon = (i / MAP_W) * TAU, lat = (0.5 - (j + 0.5) / MAP_H) * Math.PI;
    const x = Math.cos(lat) * Math.cos(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.sin(lon);
    let h = fbm(x * 3.2 + 9, y * 3.2 + 9, z * 3.2 + 9, 5) * 0.9;
    for (const c of craters) { const d = Math.hypot(x - c.x, y - c.y, z - c.z) / c.r; if (d < 1.35) h += d < 1 ? -0.55 * (1 - d * d) : 0.18 * Math.exp(-((d - 1) ** 2) * 18); }
    const k = j * MAP_W + i;
    height[k] = h;
    albedo[k] = 0.68 + 0.5 * fbm(x * 5 + 31, y * 5 + 31, z * 5 + 31, 3);
    ridge[k] = 1 - Math.abs(2 * fbm(x * 2.1 + 70, y * 2.1 + 70, z * 2.1 + 70, 3) - 1);
  }
  return (MAPS = { height, albedo, ridge });
}

/** Lumpy silhouette radius (relative) at screen angle `a`; the phases drift so the outline tumbles. */
export function silhouette(a, t) {
  return 1 + 0.075 * Math.sin(2 * a + t * 0.5) + 0.05 * Math.sin(3 * a - t * 0.37 + 1.3) + 0.03 * Math.sin(5 * a + t * 0.21 + 2.1);
}

export const RES = 168;
/** Paint the shaded asteroid into an RGBA buffer (RES×RES). `crack` 0..1 widens the glowing seams. Returns pixels drawn. */
export function shadeAsteroid(data, t, crack = 0) {
  const { height, albedo, ridge } = asteroidMaps();
  const spin = t * 0.42, tilt = 0.42, cs = Math.cos(spin), ss = Math.sin(spin), ct = Math.cos(tilt), st = Math.sin(tilt);
  // object = Rspin⁻¹ · Rtilt⁻¹ · screen
  const toObj = (x, y, z) => { const x1 = x * ct + y * st, y1 = -x * st + y * ct; return [x1 * cs - z * ss, y1, x1 * ss + z * cs]; };
  const Ls = [-0.5, 0.58, 0.64], ln = Math.hypot(...Ls), L = toObj(Ls[0] / ln, Ls[1] / ln, Ls[2] / ln);
  const thr = 1.012 - 0.075 * crack;
  data.fill(0);
  let n = 0;
  const C = RES / 2;
  for (let py = 0; py < RES; py++) for (let px = 0; px < RES; px++) {
    const dx = (px + 0.5 - C) / C * 1.1, dy = (C - py - 0.5) / C * 1.1;
    const r = silhouette(Math.atan2(dy, dx), t), nx = dx / r, ny = dy / r, d2 = nx * nx + ny * ny;
    if (d2 >= 1.02) continue;
    const nz = Math.sqrt(Math.max(0, 1 - d2));
    const [ox, oy, oz] = toObj(nx, ny, nz);
    const lon = Math.atan2(oz, ox), lat = Math.asin(clamp(oy, -1, 1));
    const iu = ((lon / TAU + 1) % 1) * MAP_W, iv = clamp((0.5 - lat / Math.PI) * MAP_H, 1, MAP_H - 2);
    const i = Math.floor(iu) % MAP_W, j = Math.floor(iv), k = j * MAP_W + i;
    const hE = height[j * MAP_W + ((i + 1) % MAP_W)] - height[j * MAP_W + ((i + MAP_W - 1) % MAP_W)], hN = height[(j - 1) * MAP_W + i] - height[(j + 1) * MAP_W + i];
    // east / north tangents at this point, then the bump-perturbed normal
    const cp = Math.hypot(ox, oz) || 1, cl = ox / cp, sl = oz / cp, sp = oy;
    const bx = ox - 2.4 * (hE * -sl + hN * -sp * cl), by = oy - 2.4 * (hN * cp), bz = oz - 2.4 * (hE * cl + hN * -sp * sl);
    const bl = Math.hypot(bx, by, bz) || 1;
    const diff = Math.max(0, (bx * L[0] + by * L[1] + bz * L[2]) / bl);
    const rim = (1 - nz) ** 3;
    const al = albedo[k] * (0.9 + 0.35 * (height[k] - 0.4));
    let rC = (40 + 150 * diff) * al + 28 * rim, gC = (36 + 128 * diff) * al + 75 * rim, bC = (34 + 112 * diff) * al + 140 * rim;
    const seam = crack > 0 ? smooth(thr, thr + 0.03, ridge[k]) * (0.55 + 0.45 * smooth(thr, 1, ridge[k])) : 0;
    if (seam > 0) { rC = lerp(rC, 255, seam); gC = lerp(gC, 120 + 100 * smooth(thr, 1, ridge[k]), seam); bC = lerp(bC, 40, seam); }
    const o = (py * RES + px) * 4;
    data[o] = rC; data[o + 1] = gC; data[o + 2] = bC; data[o + 3] = 255 * smooth(1.02, 0.95, d2);
    n++;
  }
  return n;
}

/* ------------------------------------------------------------------ the effect layer */

export function createAsteroidFx(canvas, { anchor, reduced = false } = {}) {
  const ctx = canvas.getContext('2d');
  const tex = document.createElement('canvas'); tex.width = tex.height = RES;
  const tctx = tex.getContext('2d'), img = tctx.createImageData(RES, RES);
  let W = 0, H = 0, dpr = 1, raf = 0, last = 0, T = 0, destroyed = false;
  const S = { scale: 1, crack: 0, alpha: 0, shake: 0, bloom: 0 };
  const dust = [], debris = [], rings = [];
  let tweens = [];

  function resize() {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = Math.max(1, r.width); H = Math.max(1, r.height); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  resize(); const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null; ro?.observe(canvas);

  const center = () => anchor?.() || { x: W / 2, y: H / 2 };
  const baseSize = () => clamp(Math.min(W, H) * 0.2, 104, 156);

  function tween(ms, fn, ease = easeIO) {
    return new Promise((res) => { tweens.push({ t0: -1, ms: reduced ? Math.min(ms, 60) : ms, fn, ease, res }); kick(); });
  }
  function kick() { if (!raf && !destroyed) { last = 0; raf = requestAnimationFrame(frame); } }

  function spawnDust(c, size, dt) {
    if (S.alpha < 0.3 || reduced || Math.random() > dt * 38) return;
    const a = Math.random() * TAU, r = size * 0.5 * S.scale * (0.8 + Math.random() * 0.25);
    dust.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, vx: -26 + Math.cos(a) * 14, vy: 16 + Math.sin(a) * 14, life: 1, max: 0.9 + Math.random() * 0.9, s: 0.7 + Math.random() * 1.7, gold: Math.random() < 0.4 });
  }

  function draw(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const c = center(), size = baseSize();
    const sx = (Math.random() - 0.5) * S.shake * 14, sy = (Math.random() - 0.5) * S.shake * 14;
    const cx = c.x + sx + (reduced ? 0 : Math.sin(T * 0.55 + 1) * 5), cy = c.y + sy + (reduced ? 0 : Math.sin(T * 0.9) * 7);
    spawnDust({ x: cx, y: cy }, size, dt);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = dust.length - 1; i >= 0; i--) {
      const p = dust[i]; p.life -= dt / p.max; if (p.life <= 0) { dust.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.fillStyle = p.gold ? `rgba(255,214,130,${p.life * 0.8})` : `rgba(140,200,255,${p.life * 0.7})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.5 + p.life * 0.5), 0, TAU); ctx.fill();
    }
    if (S.alpha > 0.01) {
      const D = size * S.scale;
      const glow = ctx.createRadialGradient(cx, cy, D * 0.2, cx, cy, D * (0.9 + 0.35 * S.crack));
      glow.addColorStop(0, `rgba(255,170,70,${0.38 * S.crack * S.alpha})`); glow.addColorStop(0.55, `rgba(70,140,255,${0.18 * S.alpha})`); glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow; ctx.fillRect(cx - D, cy - D, D * 2, D * 2);
      shadeAsteroid(img.data, T, S.crack); tctx.putImageData(img, 0, 0);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = S.alpha; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tex, cx - D * 0.55, cy - D * 0.55, D * 1.1, D * 1.1); ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = debris.length - 1; i >= 0; i--) {
      const p = debris[i]; p.life -= dt / p.max; if (p.life <= 0) { debris.splice(i, 1); continue; }
      const drag = Math.exp(-1.4 * dt); p.vx *= drag; p.vy *= drag; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = clamp(p.life * 1.6);
      ctx.beginPath(); p.poly.forEach(([a, r], k) => { const x = Math.cos(a) * r * p.s, y = Math.sin(a) * r * p.s; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath();
      const hot = clamp(p.life * 1.4 - 0.3);
      ctx.fillStyle = `rgb(${Math.round(70 + 185 * hot)},${Math.round(60 + 90 * hot)},${Math.round(56 + 20 * hot)})`; ctx.shadowColor = 'rgba(255,150,60,.9)'; ctx.shadowBlur = 14 * hot; ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt / r.dur; if (r.t >= 1) { rings.splice(i, 1); continue; }
      const e = 1 - (1 - r.t) ** 3;
      ctx.strokeStyle = r.color.replace('A', String((1 - r.t) * 0.9)); ctx.lineWidth = Math.max(1, r.w * (1 - r.t)); ctx.beginPath(); ctx.arc(r.x, r.y, e * r.max, 0, TAU); ctx.stroke();
    }
    if (S.bloom > 0.01) {
      const b = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.55 * S.bloom);
      b.addColorStop(0, `rgba(255,248,230,${Math.min(1, S.bloom * 1.2)})`); b.addColorStop(0.3, `rgba(255,190,110,${S.bloom * 0.5})`); b.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = b; ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function frame(now) {
    raf = 0; if (destroyed) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; T += dt;
    tweens = tweens.filter((tw) => {
      if (tw.t0 < 0) tw.t0 = now;
      const u = clamp((now - tw.t0) / tw.ms); tw.fn(tw.ease(u), u);
      if (u >= 1) { tw.res(); return false; } return true;
    });
    draw(dt);
    if (tweens.length || dust.length || debris.length || rings.length || S.alpha > 0.01 || S.bloom > 0.01) raf = requestAnimationFrame(frame);
  }

  return {
    /** Fade the floating asteroid in. */
    show() { const a0 = S.alpha; return tween(900, (e) => { S.alpha = lerp(a0, 1, e); }); },
    /** Scale up and crack open with glowing seams; resolves when the seams are lit, then it dissolves. */
    async transform() {
      const s0 = S.scale;
      await tween(1150, (e) => { S.scale = lerp(s0, 2.5, e * e); S.crack = e; S.shake = smooth(0.2, 1, e) * 0.9; }, (u) => u);
      S.bloom = 0.55; S.shake = 0;
      tween(520, (e) => { S.alpha = 1 - e; S.bloom = 0.55 * (1 - e); S.scale = lerp(2.5, 3.1, e); });
    },
    /** The panel collapses back into the asteroid (sign-in success), then it shakes. */
    async reform() {
      S.scale = 2.6; S.crack = 1;
      await tween(520, (e) => { S.alpha = e; S.scale = lerp(2.6, 1.15, e); S.shake = e * 0.5; });
      await tween(420, (e) => { S.shake = 0.5 + e * 0.9; S.scale = lerp(1.15, 1, e); }, (u) => u);
    },
    /** Debris, shockwave and a bloom flash. */
    explode() {
      const c = center(), diag = Math.hypot(W, H), k = diag / 1400;
      S.alpha = 0; S.shake = 0;
      for (let i = 0; i < (reduced ? 0 : 190); i++) {
        const a = Math.random() * TAU, sp = (260 + Math.random() ** 1.5 * 1500) * k, nv = 5 + Math.floor(Math.random() * 3);
        debris.push({ x: c.x, y: c.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12, s: 2.5 + Math.random() ** 2 * 10, life: 1, max: 1.1 + Math.random() * 0.9,
          poly: Array.from({ length: nv }, (_, q) => [(q / nv) * TAU, 0.6 + Math.random() * 0.6]) });
      }
      rings.push({ x: c.x, y: c.y, t: 0, dur: 1.0, max: diag * 0.62, w: 16, color: 'rgba(170,222,255,A)' }, { x: c.x, y: c.y, t: 0, dur: 1.4, max: diag * 0.8, w: 7, color: 'rgba(255,214,140,A)' });
      S.bloom = 1;
      return tween(700, (e) => { S.bloom = 1 - e; }, (u) => u);
    },
    get state() { return S; },
    destroy() { destroyed = true; cancelAnimationFrame(raf); ro?.disconnect(); },
  };
}
