/**
 * Scene 0 – the cloud curtain.
 * Two dense banks of procedurally painted cumulus cover the screen, a glowing logo sits in the seam, and
 * once the app is ready the banks part like a theatre curtain: they drift outward and toward the camera while
 * fading, with light rays leaking through the gap. 2D canvas only (no dependencies), plays once per session.
 */
const KEY = 'wip.curtain';
export const curtainSeen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } };
const markSeen = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ } };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** power3.inOut */
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** One soft cumulus puff: many overlapping radial blobs, lit from above, blue shadow below. */
export function puffSprite(seed, size = 256) {
  const r = rng(seed), c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), n = 30;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * size * 0.27;
    const x = size / 2 + Math.cos(a) * d * 1.25, y = size / 2 + Math.sin(a) * d * 0.8, rad = size * (0.1 + r() * 0.16);
    const up = clamp(0.5 - (y - size / 2) / (size * 0.5), 0, 1);                      // 1 = top of the puff
    const R = Math.round(92 + 163 * up), G = Math.round(116 + 139 * up), B = Math.round(168 + 87 * up);
    const rg = g.createRadialGradient(x, y - rad * 0.2, rad * 0.1, x, y, rad);
    rg.addColorStop(0, `rgba(${R},${G},${B},.95)`); rg.addColorStop(0.6, `rgba(${R - 14},${G - 12},${B - 8},.55)`); rg.addColorStop(1, `rgba(${R - 30},${G - 26},${B - 16},0)`);
    g.fillStyle = rg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return c;
}

/** Pure layout of one bank (exported for tests): jittered grid so the half-screen is fully covered. */
export function bankLayout(seed, cols = 11, rows = 8) {
  const r = rng(seed), out = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const z = r();
    out.push({ u: -0.1 + ((i + r() * 0.8) / cols) * 0.72, v: -0.08 + ((j + r() * 0.8) / rows) * 1.16, z, s: 0.34 + 0.4 * r() + 0.2 * z, spr: Math.floor(r() * 5), ph: r() * 6.28 });
  }
  return out.sort((a, b) => a.z - b.z);
}

/** Where a puff is at open-progress p (exported for tests). */
export function puffAt(pf, side, p, W, H) {
  const out = ease(p), speed = 0.55 + 0.85 * pf.z;
  const cx = W / 2 + side * (pf.u * W) , cy = pf.v * H;
  const toward = 1 + out * 1.1 * pf.z;                                              // grows toward the camera
  const x = W / 2 + (cx - W / 2) * toward + side * out * W * 0.62 * speed;
  const y = H / 2 + (cy - H / 2) * toward;
  const alpha = clamp(1 - smooth(0.12 + 0.2 * (1 - pf.z), 0.95, p), 0, 1) ** 1.15;
  return { x, y, size: pf.s * H * toward * (1 + out * 0.35), alpha };
}

export function createCurtain({ reduced = false } = {}) {
  const root = document.documentElement;
  root.dataset.curtain = 'playing';
  const canvas = document.createElement('canvas'); canvas.className = 'curtain__cv';
  const logo = document.createElement('div'); logo.className = 'curtain__core';
  const mark = document.createElement('div'); mark.className = 'curtain__logo'; mark.textContent = 'Prepared India';
  const bar = document.createElement('div'); bar.className = 'curtain__bar'; bar.append(document.createElement('i'));
  logo.append(mark, bar);
  const skip = document.createElement('button'); skip.type = 'button'; skip.className = 'curtain__skip'; skip.textContent = 'Skip';
  const el = document.createElement('div'); el.className = 'curtain'; el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'Loading Prepared India');
  el.append(canvas, logo, skip);
  document.body.append(el);

  const ctx = reduced ? null : canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, raf = 0, destroyed = false;
  const sprites = reduced ? [] : [11, 23, 37, 41, 59].map((s) => puffSprite(s));
  const banks = [{ side: -1, items: bankLayout(7) }, { side: 1, items: bankLayout(19) }];
  let p = 0, openAt = 0, openMs = 3000, opening = false, resolveDone;
  const done = new Promise((res) => { resolveDone = res; });

  function resize() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  resize(); addEventListener('resize', resize);

  function draw(t) {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const out = ease(p), fade = clamp(1 - smooth(0.3, 0.95, p));
    for (const bank of banks) {
      // filler behind the puffs: runs ahead of them, so its edge is never visible
      const edge = bank.side * out * W * 1.5;
      const gx = W / 2 + edge, x0 = bank.side < 0 ? gx - W * 0.62 : gx - W * 0.05, rw = W * 0.67;
      const gr = ctx.createLinearGradient(x0, 0, x0 + rw, 0);
      gr.addColorStop(0, '#5d76a3'); gr.addColorStop(0.5, '#7b93bd'); gr.addColorStop(1, '#5d76a3');
      ctx.globalAlpha = fade; ctx.fillStyle = gr; ctx.fillRect(x0, -2, rw, H + 4); ctx.globalAlpha = 1;
      for (const pf of bank.items) {
        const q = puffAt(pf, bank.side, p, W, H);
        if (q.alpha <= 0.01) continue;
        const bob = Math.sin(t * 0.0006 + pf.ph) * 6 * (1 - out);                     // the banks breathe while waiting
        ctx.globalAlpha = q.alpha; ctx.drawImage(sprites[pf.spr], q.x - q.size / 2, q.y - q.size / 2 + bob, q.size, q.size);
      }
    }
    ctx.globalAlpha = 1;
    if (p > 0.01) {                                                                    // light leaking through the gap
      const k = Math.sin(Math.PI * clamp(p * 1.05)) ** 1.3;
      ctx.globalCompositeOperation = 'lighter';
      const cg = ctx.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, Math.max(W, H) * 0.7);
      cg.addColorStop(0, `rgba(255,236,190,${0.3 * k})`); cg.addColorStop(0.35, `rgba(150,200,255,${0.12 * k})`); cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cg; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 9; i++) {
        const a = (i - 4) * 0.085 + Math.sin(t * 0.0004 + i) * 0.012, w = 0.02 + 0.02 * ((i * 7) % 3);
        const rg = ctx.createLinearGradient(W / 2, -H * 0.1, W / 2 + Math.sin(a) * H, H);
        rg.addColorStop(0, `rgba(255,240,205,${0.1 * k})`); rg.addColorStop(1, 'rgba(255,240,205,0)');
        ctx.fillStyle = rg; ctx.beginPath();
        ctx.moveTo(W / 2 - W * 0.05, -H * 0.1); ctx.lineTo(W / 2 + W * 0.05, -H * 0.1);
        ctx.lineTo(W / 2 + Math.sin(a) * H + W * w, H); ctx.lineTo(W / 2 + Math.sin(a) * H - W * w, H); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  function frame(t) {
    if (destroyed) return;
    if (opening) {
      p = clamp((t - openAt) / openMs);
      el.style.setProperty('--p', String(p));
      if (p >= 1) { finish(); return; }
    }
    draw(t);
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (destroyed) return;
    destroyed = true; cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('keydown', onKey);
    el.remove(); root.dataset.curtain = 'done'; markSeen();
    document.dispatchEvent(new CustomEvent('curtain:done')); resolveDone();
  }

  /** Part the banks. `fast` is the Skip path. */
  function open({ fast = false } = {}) {
    if (opening || destroyed) return done;
    opening = true; el.classList.add('is-opening');
    root.dataset.curtain = 'opening';
    if (reduced) {                                                                     // plain cross-fade
      el.style.transition = 'opacity .45s ease'; el.style.opacity = '0'; setTimeout(finish, 480); return done;
    }
    openMs = fast ? 700 : 3000; openAt = performance.now();
    return done;
  }
  const onKey = (e) => { if (e.key === 'Escape') open({ fast: true }); };
  addEventListener('keydown', onKey);
  skip.addEventListener('click', () => open({ fast: true }));
  skip.focus({ preventScroll: true });
  if (!reduced) raf = requestAnimationFrame(frame);

  let prog = 0;
  return {
    done, open,
    progress(x) { prog = Math.max(prog, clamp(x)); bar.firstChild.style.transform = `scaleX(${prog})`; },
    get opening() { return opening; },
    el,
  };
}

/**
 * Show the curtain over the app and open it once `ready` settles (min 1 s on screen so the logo is seen,
 * and never longer than 4 s). Resolves when the curtain is gone. No-op after the first play in a session.
 */
export function playCurtain({ ready, reduced = false } = {}) {
  if (curtainSeen()) { document.documentElement.dataset.curtain = 'done'; return Promise.resolve(); }
  const c = createCurtain({ reduced });
  const t0 = performance.now();
  const tick = setInterval(() => c.progress(Math.min(0.9, (performance.now() - t0) / 1800)), 60);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  Promise.race([Promise.resolve(ready).catch(() => null), wait(4000)])
    .then(() => wait(Math.max(0, 1000 - (performance.now() - t0))))
    .then(() => { clearInterval(tick); c.progress(1); return wait(220); })
    .then(() => c.open());
  return c.done;
}

/** Resolves once the curtain is gone (immediately when it never played). */
export function afterCurtain() {
  return document.documentElement.dataset.curtain === 'done' || !document.documentElement.dataset.curtain
    ? Promise.resolve() : new Promise((res) => document.addEventListener('curtain:done', res, { once: true }));
}
