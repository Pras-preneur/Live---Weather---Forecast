/**
 * Pure maths for the hero scroll sequence (no DOM, unit tested).
 *
 * progress p in [0,1] is the scroll position through the pinned hero section.
 * Everything is a pure function of p, so the sequence is scrubbed and fully reversible.
 *
 *   0.00-0.30  the one Earth leaves the palm and flies to the front, centred; the figure fades away
 *   0.15-0.50  Earth spins to face India; outlines + weather pins glow in
 *   0.40-0.58  floating glass cards arrive around the Earth
 *   0.50-0.60  the Earth becomes interactive (drag, pick a city, focus) and shows the app's operations
 */
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3;

/** The source artwork: figure crop is 1308x1240; palm at (970,78) and Earth centre at (970,-78), radius 140. */
export const ART = { w: 1308, h: 1240, palmX: 970, palmY: 78, earthX: 970, earthY: -78, earthR: 140 };

/**
 * Where everything goes for a given hero box. The figure is large and centred; its lower edge runs
 * off the bottom (the rock fades out) and floats above a ground shadow.
 */
export function layout(W, H) {
  const wide = W >= 1000;
  const fh = Math.min(H * (wide ? 0.86 : 0.58), (W * (wide ? 0.72 : 0.98) * ART.h) / ART.w);
  const fw = (fh * ART.w) / ART.h;
  const left = (W - fw) / 2;
  const top = wide ? H * 0.19 : H - fh * 0.98;
  const k = fh / ART.h;
  return {
    wide, fig: { left, top, w: fw, h: fh },
    shadow: { x: W / 2, y: H - Math.max(34, H * 0.085), w: fw * 0.8, h: Math.max(20, fw * 0.115) },
    earth0: { x: left + ART.earthX * k, y: top + ART.earthY * k, r: ART.earthR * k },
    center: { x: W * 0.5, y: H * (wide ? 0.5 : 0.31), r: wide ? Math.min(W * 0.2, H * 0.34) : Math.min(W * 0.32, H * 0.2) },
  };
}

/** Timeline: 0-0.3 Earth flies to the camera, 0.15-0.5 turns to India, 0.4-0.6 UI arrives, 0.55-1 the Earth is the interface. */
export function sceneAt(p, W, H) {
  const L = layout(W, H);
  const a = easeOut(smooth(0, 0.3, p));
  const arc = Math.sin(a * Math.PI) * H * 0.08;               // slight rise so the flight is an arc, not a line
  return {
    layout: L,
    earth: { x: lerp(L.earth0.x, L.center.x, a), y: lerp(L.earth0.y, L.center.y, a) - arc, r: lerp(L.earth0.r, L.center.r, a), spin: smooth(0.15, 0.5, p), glow: lerp(0.5, 1, a) },
    figure: { ty: lerp(0, H * 0.14, smooth(0, 0.3, p)), scale: lerp(1, 1.1, smooth(0, 0.3, p)), opacity: 1 - smooth(0.04, 0.26, p) },
    title: { opacity: 1 - smooth(0.01, 0.12, p), ty: -lerp(0, 60, smooth(0, 0.14, p)) },
    cue: { opacity: 1 - smooth(0, 0.05, p) },
    outline: smooth(0.22, 0.45, p), pins: smooth(0.3, 0.5, p) * (1 - smooth(0.5, 0.6, p)),
    cards: smooth(0.4, 0.58, p), rays: smooth(0.03, 0.22, p) * (1 - smooth(0.4, 0.6, p) * 0.6),
    interactive: smooth(0.5, 0.6, p),
  };
}

/** Scroll position -> progress for a pinned section: top = section's offset in the scroller. */
export function progressOf(scrollTop, top, sectionH, viewH) {
  const run = Math.max(1, sectionH - viewH);
  return clamp01((scrollTop - top) / run);
}

/** Frame-rate independent smoothing (a Lenis-like inertia without hijacking native scroll). */
export function smoothTo(cur, target, dt, tau = 0.12) {
  const k = 1 - Math.exp(-dt / tau);
  const v = cur + (target - cur) * k;
  return Math.abs(target - v) < 0.0004 ? target : v;
}
