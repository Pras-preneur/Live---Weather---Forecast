/**
 * Pure helpers for the page background: a planet's limb seen from orbit (warm cloud decks, thin blue atmosphere,
 * a bright glint) with a faint star-chart laid over it (orbit rings, a gold sun, crosshair guides, small worlds
 * that travel their orbits). Everything here is plain maths and plain data, so it is unit-tested without a canvas.
 * The drawing itself lives in sky.js.
 */
const TAU = Math.PI * 2;

/** Small deterministic PRNG, so the picture is the same on every load and on every screen size. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seamless (horizontally tiling) value noise, 0..1. */
export function tileNoise(w, h, cell, seed) {
  const r = rng(seed), cols = Math.max(1, Math.ceil(w / cell)), gw = cols + 1, gh = Math.ceil(h / cell) + 2;
  const g = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) { for (let x = 0; x < cols; x++) g[y * gw + x] = r(); g[y * gw + cols] = g[y * gw]; }   // last column = first, so it tiles
  const out = new Float32Array(w * h), s = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const fy = y / cell, y0 = Math.floor(fy), ty = s(fy - y0);
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * cols, x0 = Math.min(cols - 1, Math.floor(fx)), tx = s(fx - x0);
      const a = g[y0 * gw + x0], b = g[y0 * gw + x0 + 1], c = g[(y0 + 1) * gw + x0], d = g[(y0 + 1) * gw + x0 + 1];
      out[y * w + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return out;
}

/** Layered noise, stretched sideways so the clouds form long bands (like cloud decks seen at a grazing angle). */
export function bandNoise(w, h, seed) {
  const o = [[40, 1], [20, 0.55], [10, 0.3], [5, 0.16]].map(([c, k], i) => ({ n: tileNoise(w, h, c, seed + i * 31), k }));
  const total = o.reduce((s, v) => s + v.k, 0), out = new Float32Array(w * h);
  for (const { n, k } of o) for (let i = 0; i < out.length; i++) out[i] += (n[i] * k) / total;
  return out;
}

/**
 * The layout of the planet for a given viewport: its centre and radius, chosen so a gentle arc crosses the
 * lower part of the screen, plus where the bright glint on the limb sits.
 */
export function planetGeometry(W, H) {
  const R = Math.max(W * 1.05, H * 1.6), top = H * (W / H > 1.2 ? 0.62 : 0.7);
  const cx = W * 0.46, cy = top + R;
  const gx = W * 0.7, gy = cy - Math.sqrt(Math.max(0, R * R - (gx - cx) ** 2));      // the limb's height at the glint column
  return { cx, cy, R, top, glint: { x: gx, y: gy } };
}

/** Point on an ellipse that is rotated by `tilt`, at angle `a`. */
export function ellipsePoint(cx, cy, rx, ry, tilt, a) {
  const x = Math.cos(a) * rx, y = Math.sin(a) * ry, c = Math.cos(tilt), s = Math.sin(tilt);
  return [cx + x * c - y * s, cy + x * s + y * c];
}

/** Angle of a body at time t (seconds): slower on wider orbits, like real ones. */
export const orbitAngle = (body, t) => body.phase + (TAU * t) / body.period;

/**
 * The star chart: a central star with orbit rings and radiating guide lines, a large gold sun to one side,
 * long crosshair guides, small worlds on the rings, and little "annotation" blocks. All positions are fractions
 * of the viewport (0..1) or of its short side, so the chart scales with the screen.
 */
export function chartLayout(seed = 7) {
  const r = rng(seed);
  const centre = { x: 0.56, y: 0.4 };
  const orbits = Array.from({ length: 6 }, (_, i) => ({
    rx: 0.07 + i * 0.075 + r() * 0.012, ry: (0.07 + i * 0.075) * (0.36 + r() * 0.08), tilt: -0.22 + r() * 0.1, alpha: 0.2 - i * 0.02,
  }));
  const bodies = orbits.flatMap((o, i) => Array.from({ length: i < 2 ? 1 : 2 }, (_, k) => ({
    orbit: i, phase: r() * TAU, period: 80 + i * 55 + r() * 40, size: 1.6 + r() * 2.6 + (k ? 0 : 0.6),
    hue: r() < 0.55 ? 'gold' : r() < 0.6 ? 'blue' : 'pale', ring: r() < 0.25,
  })));
  const rays = Array.from({ length: 48 }, (_, i) => ({ a: (i / 48) * TAU + r() * 0.05, len: 0.1 + r() * 0.5, alpha: 0.05 + r() * 0.1 }));
  const blocks = Array.from({ length: 9 }, () => ({ x: 0.03 + r() * 0.94, y: 0.06 + r() * 0.62, w: 0.04 + r() * 0.06, rows: 2 + Math.floor(r() * 4) }));
  const ticks = Array.from({ length: 40 }, (_, i) => ({ at: (i + 0.5) / 40, long: i % 5 === 0 }));
  return {
    centre, orbits, bodies, rays, blocks, ticks,
    sun: { x: 0.14, y: 0.42, r: 0.045, rings: [1.4, 1.9, 2.5, 3.2, 4.0, 4.9] },
    guides: { vx: [0.56, 0.14], hy: [0.4, 0.42] },
  };
}

/** Warm cloud-deck colour for a noise value and a height above the limb (0 at the rim, 1 deep in the planet). */
export function deckColour(n, depth) {
  const k = Math.max(0, Math.min(1, n)), lit = 1 - 0.78 * Math.min(1, depth * 1.2);
  return [(70 + 170 * k) * lit, (42 + 110 * k * k) * lit, (26 + 62 * k * k * k) * lit];
}

/** Brightness of the sun glint at time t: a slow, uneven shimmer, never fully off. */
export const glint = (t) => 0.72 + 0.18 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.9 + 1.3);
