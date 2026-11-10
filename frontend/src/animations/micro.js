/**
 * Micro-interactions, all event-delegated from one root so pages need no wiring:
 *  - ripple on .btn press
 *  - magnetic pull on .btn--primary / [data-magnetic] (mouse only)
 *  - luminous cursor: eased glow orb + light trail, swells over clickable things, pulses on click, and lights the
 *    border of glass cards under the pointer (desktop, full mode, dark theme; stops drawing when the pointer rests)
 * Everything is off in static mode, in low-power mode (trail/magnet) and with prefers-reduced-motion.
 */
export const MAGNET_RADIUS = 70, MAGNET_MAX = 7;

/** Offset (px) pulling an element towards the pointer. (dx,dy) = pointer minus element centre. */
export function magnet(dx, dy, radius = MAGNET_RADIUS, max = MAGNET_MAX) {
  const d = Math.hypot(dx, dy);
  if (d >= radius || d === 0) return [0, 0];
  const k = (1 - d / radius) * max / d;
  return [dx * k, dy * k];
}
/** Trail point life: 1 -> 0 over `ms`. */
export const trailAlpha = (age, ms = 520) => Math.max(0, 1 - age / ms);

export function startMicro(root = document, { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
  const html = document.documentElement;
  const mode = () => html.dataset.fx || 'full';
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // ---- ripple
  const onDown = (e) => {
    if (reduced || mode() === 'static' || e.button > 0) return;
    const b = e.target.closest?.('.btn'); if (!b || b.disabled) return;
    const r = b.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2;
    const s = document.createElement('span'); s.className = 'ripple'; s.setAttribute('aria-hidden', 'true');
    Object.assign(s.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px` });
    b.append(s); s.addEventListener('animationend', () => s.remove(), { once: true }); setTimeout(() => s.remove(), 900);
  };
  root.addEventListener('pointerdown', onDown, { passive: true });

  // ---- magnetic buttons
  let magEl = null;
  const reset = (el) => { if (el) { el.style.translate = ''; el.classList.remove('is-magnet'); } };
  const onMove = (e) => {
    if (e.pointerType !== 'mouse' || reduced || mode() !== 'full') { reset(magEl); magEl = null; return; }
    const cand = e.target.closest?.('.btn--primary, [data-magnetic]');
    if (magEl && magEl !== cand) { reset(magEl); magEl = null; }
    const el = cand || magEl; if (!el || el.disabled) return;
    const r = el.getBoundingClientRect(); const [x, y] = magnet(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), Math.max(MAGNET_RADIUS, Math.max(r.width, r.height) / 2 + 20));
    el.classList.add('is-magnet'); el.style.translate = `${x}px ${y}px`; magEl = el;
  };
  root.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('pointerleave', () => { reset(magEl); magEl = null; }, { passive: true });

  // ---- luminous cursor: a soft orb that trails the pointer, swells over anything clickable, pulses on press,
  //      leaves a fading light trail, and lights up the border of glass cards under it (--sx/--sy)
  const INTERACTIVE = 'a[href], button, [role="button"], [role="option"], [role="menuitem"], input, select, textarea, summary, label, [data-magnetic], .lcard, .feat, .hero3d__hit.is-over';
  let orb = null, cv = null, ctx = null, pts = [], raf = 0, dpr = 1, ox = -100, oy = -100, tx = -100, ty = -100, seen = false, spotEl = null, spotRaf = 0, lastSpot = null;
  const fit = () => { dpr = Math.min(devicePixelRatio || 1, 2); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
  const active = () => fine && !reduced && mode() === 'full' && html.dataset.theme !== 'light';
  function build() {
    orb = document.createElement('div'); orb.className = 'cursor-orb'; orb.setAttribute('aria-hidden', 'true');
    orb.append(Object.assign(document.createElement('i'), { className: 'cursor-orb__halo' }), Object.assign(document.createElement('i'), { className: 'cursor-orb__core' }));
    cv = document.createElement('canvas'); cv.className = 'cursor-trail'; cv.setAttribute('aria-hidden', 'true');
    document.body.append(cv, orb); ctx = cv.getContext('2d'); fit(); addEventListener('resize', fit);
  }
  function frame(now) {
    raf = 0;
    if (!active()) { ctx.clearRect(0, 0, cv.width, cv.height); orb.style.opacity = '0'; return; }
    const k = 0.28; ox += (tx - ox) * k; oy += (ty - oy) * k;           // the orb eases towards the pointer
    orb.style.transform = `translate3d(${ox}px, ${oy}px, 0)`; orb.style.opacity = seen ? '1' : '0';
    ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, cv.width, cv.height); ctx.globalCompositeOperation = 'lighter';
    pts = pts.filter((p) => now - p.t < 700);
    for (const p of pts) {
      const a = trailAlpha(now - p.t, 700), r = (4 + 16 * a) * dpr, x = p.x * dpr, y = p.y * dpr, g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${0.42 * a * a})`); g.addColorStop(0.4, `rgba(180,205,255,${0.2 * a})`); g.addColorStop(1, 'rgba(120,160,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    }
    if (pts.length || Math.hypot(tx - ox, ty - oy) > 0.4) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && cv) raf = requestAnimationFrame(frame); };
  function spot(e) {
    const el = e.target.closest?.('.glass, .feat, .lcard'); if (!el) { if (spotEl) { spotEl = null; } return; }
    spotEl = el; lastSpot = e;
    if (spotRaf) return;
    spotRaf = requestAnimationFrame(() => { spotRaf = 0; if (!spotEl || !lastSpot) return; const r = spotEl.getBoundingClientRect(); spotEl.style.setProperty('--sx', `${lastSpot.clientX - r.left}px`); spotEl.style.setProperty('--sy', `${lastSpot.clientY - r.top}px`); });
  }
  const onTrail = (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!active()) { if (orb) orb.style.opacity = '0'; return; }
    if (!cv) build();
    tx = e.clientX; ty = e.clientY; if (!seen) { ox = tx; oy = ty; seen = true; }
    orb.classList.toggle('is-hover', !!e.target.closest?.(INTERACTIVE));
    const last = pts[pts.length - 1]; if (!last || Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 5) { pts.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (pts.length > 40) pts.shift(); }
    spot(e); kick();
  };
  const onPress = (e) => { if (!orb || e.pointerType !== 'mouse') return; orb.classList.add('is-down'); };
  const onRelease = () => { if (!orb) return; orb.classList.remove('is-down'); orb.classList.remove('is-pulse'); void orb.offsetWidth; orb.classList.add('is-pulse'); };
  const onLeave = () => { seen = false; if (orb) orb.style.opacity = '0'; };
  if (fine && !reduced) {
    addEventListener('pointermove', onTrail, { passive: true }); addEventListener('pointerdown', onPress, { passive: true });
    addEventListener('pointerup', onRelease, { passive: true }); document.documentElement.addEventListener('pointerleave', onLeave, { passive: true });
  }

  return { destroy() { root.removeEventListener('pointerdown', onDown); root.removeEventListener('pointermove', onMove); removeEventListener('pointermove', onTrail); removeEventListener('pointerdown', onPress); removeEventListener('pointerup', onRelease); html.removeEventListener('pointerleave', onLeave); removeEventListener('resize', fit); cancelAnimationFrame(raf); cv?.remove(); orb?.remove(); } };
}
