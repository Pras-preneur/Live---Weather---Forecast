/**
 * Procedural terrain for the 3D India map. Pure maths on typed arrays (no DOM, no WebGL), so it is unit-tested.
 *
 * Land comes from the same coarse outlines as the 2D map. Heights are built from the real big shapes of the
 * subcontinent: the Himalaya and Karakoram arc, the Tibetan plateau behind it, the Western and Eastern Ghats, the
 * Deccan plateau, Aravalli, Vindhya/Satpura, the Patkai hills in the north-east, and the flat Indo-Gangetic plain and
 * Thar desert. Rivers are painted in. It is ILLUSTRATIVE (not survey data); a real DEM can replace it later.
 */
import { WORLD_LAND, INDIA_RINGS, SRI_LANKA, WATER } from '../data/landData.js';
import { distanceInside } from '../utils/depth.js';

export const BOUNDS = { lon0: 66.5, lon1: 99, lat0: 5, lat1: 38 };
export const KX = Math.cos((22 * Math.PI) / 180);                    // same longitude squash as the 2D map
export const CENTRE = { lon: (BOUNDS.lon0 + BOUNDS.lon1) / 2, lat: (BOUNDS.lat0 + BOUNDS.lat1) / 2 };
const HALF = (BOUNDS.lat1 - BOUNDS.lat0) / 2;                          // world unit = half the latitude span
export const WORLD_HALF_X = ((BOUNDS.lon1 - BOUNDS.lon0) * KX) / 2 / HALF;   // map is [-HALF_X, HALF_X] x [-1, 1]
export const Z_SCALE = 0.1;                                            // world height of the highest peak

/** lon/lat -> world x,y (z is up). */
export const toWorld = (lon, lat) => [((lon - CENTRE.lon) * KX) / HALF, (lat - CENTRE.lat) / HALF];
/** world x,y -> lon/lat. */
export const fromWorld = (x, y) => [CENTRE.lon + (x * HALF) / KX, CENTRE.lat + y * HALF];

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ---------- raster helpers ----------
/** Even-odd scanline fill of polygons (lon/lat rings) into a w*h Uint8Array. */
export function rasterRings(rings, w, h) {
  const out = new Uint8Array(w * h), sx = w / (BOUNDS.lon1 - BOUNDS.lon0), sy = h / (BOUNDS.lat1 - BOUNDS.lat0);
  for (const ring of rings) {
    const pts = ring.map(([lo, la]) => [(lo - BOUNDS.lon0) * sx, (BOUNDS.lat1 - la) * sy]);
    let y0 = Infinity, y1 = -Infinity; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, Math.ceil(y1)); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.round(xs[k])); x < Math.min(w, Math.round(xs[k + 1])); x++) out[y * w + x] ^= 1;
    }
  }
  return out;
}

function blur(src, w, h, r, passes = 2) {
  let a = Float32Array.from(src);
  for (let p = 0; p < passes; p++) {
    const t = new Float32Array(a.length), n = 2 * r + 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += a[y * w + Math.min(w - 1, Math.max(0, x + k))]; t[y * w + x] = s / n; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[Math.min(h - 1, Math.max(0, y + k)) * w + x]; a[y * w + x] = s / n; }
  }
  return a;
}

/** Remove thin slivers from a mask (erode then dilate by r pixels). */
function open(mask, w, h, r) {
  const d = distanceInside(mask, w, h), e = new Uint8Array(w * h); for (let i = 0; i < e.length; i++) e[i] = d[i] > r ? 1 : 0;
  const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = e[i] ? 0 : 1;
  const d2 = distanceInside(inv, w, h), out = new Uint8Array(w * h); for (let i = 0; i < out.length; i++) out[i] = e[i] || (mask[i] && d2[i] <= r) ? 1 : 0;
  return out;
}

// ---------- hash noise ----------
function hash(x, y) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), tx = smooth(0, 1, x - xi), ty = smooth(0, 1, y - yi); return mix(mix(hash(xi, yi), hash(xi + 1, yi), tx), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), tx), ty); }
export function fbm(x, y, oct = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s / 0.96875; }

// ---------- geography ----------
const RIDGES = [
  { n: 'karakoram', h: 0.92, w: 1.3, r: 1, p: [[73.2, 36.4], [75.5, 36.0], [77.6, 35.4]] },
  { n: 'himalaya', h: 1.0, w: 1.5, r: 1, p: [[74.6, 34.4], [77.2, 33.0], [78.9, 31.6], [80.6, 30.3], [82.6, 29.3], [84.6, 28.5], [86.6, 28.0], [88.3, 27.8], [90.2, 28.0], [92.2, 28.4], [94.2, 28.8], [96.6, 29.0]] },
  { n: 'outer', h: 0.5, w: 1.0, r: 0.8, p: [[74.0, 34.2], [75.9, 32.8], [77.6, 31.3], [79.0, 30.4]] },
  { n: 'zanskar', h: 0.64, w: 1.3, r: 0.9, p: [[76.4, 34.8], [78.4, 34.0], [80.2, 34.6]] },
  { n: 'patkai', h: 0.5, w: 0.9, r: 0.8, p: [[93.3, 22.7], [93.9, 24.4], [94.8, 26.0], [96.1, 27.5]] },
  { n: 'meghalaya', h: 0.24, w: 0.6, r: 0.5, p: [[90.0, 25.4], [91.8, 25.4], [92.6, 25.6]] },
  { n: 'western ghats', h: 0.38, w: 0.55, r: 0.7, p: [[73.2, 21.2], [73.4, 19.2], [73.7, 17.5], [74.4, 15.2], [75.2, 12.8], [76.4, 10.8], [77.2, 9.3], [77.4, 8.4]] },
  { n: 'eastern ghats', h: 0.25, w: 0.75, r: 0.7, p: [[85.0, 20.3], [83.4, 18.7], [81.5, 17.4], [79.5, 15.0], [78.4, 12.5], [77.6, 11.2]] },
  { n: 'aravalli', h: 0.13, w: 0.45, r: 0.7, p: [[72.9, 24.2], [73.8, 25.4], [75.2, 26.6], [76.6, 28.2]] },
  { n: 'vindhya', h: 0.1, w: 0.55, r: 0.6, p: [[74.8, 22.4], [77.5, 22.6], [80.0, 22.5], [82.5, 23.2]] },
  { n: 'chota nagpur', h: 0.09, w: 0.7, r: 0.5, p: [[84.0, 23.4], [86.0, 23.2], [87.0, 23.5]] },
  { n: 'sri lanka', h: 0.27, w: 0.45, r: 0.5, p: [[80.6, 7.4], [80.8, 6.9]] },
].map((g) => { const xs = g.p.map((q) => q[0]), ys = g.p.map((q) => q[1]), m = g.w * 4; return { ...g, box: [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...ys) - m, Math.max(...ys) + m] }; });

const MAIN_RIDGE = RIDGES[1].p;
const ridgeLat = (lon) => { const p = MAIN_RIDGE; if (lon <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (lon <= p[i][0]) return mix(p[i - 1][1], p[i][1], (lon - p[i - 1][0]) / (p[i][0] - p[i - 1][0])); return p[p.length - 1][1]; };

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Normalised elevation 0..1 at a place (before the coastline ramp). */
export function elevation(lon, lat) {
  let e = 0.035;
  for (const g of RIDGES) {
    if (lon < g.box[0] || lon > g.box[1] || lat < g.box[2] || lat > g.box[3]) continue;
    let d = Infinity; for (let i = 1; i < g.p.length; i++) d = Math.min(d, segDist(lon, lat, g.p[i - 1][0], g.p[i - 1][1], g.p[i][0], g.p[i][1]));
    if (g.p.length === 2) d = Math.min(d, segDist(lon, lat, g.p[0][0], g.p[0][1], g.p[1][0], g.p[1][1]));
    const peak = g.h * Math.exp(-((d / g.w) ** 2)) * (0.8 + 0.4 * fbm(lon * 3.1, lat * 3.1, 3));
    e = Math.max(e, 0.035 + peak);
  }
  const north = lon > 73 && lon < 98 ? smooth(0.2, 1.8, lat - ridgeLat(lon)) : 0;      // the Tibetan plateau behind the Himalaya
  e = Math.max(e, 0.035 + 0.4 * north * (0.85 + 0.3 * fbm(lon * 0.8, lat * 0.8, 3)));
  const deccan = 0.11 * Math.exp(-(((lon - 77.6) / 4.4) ** 2)) * smooth(22.8, 19.6, lat) * smooth(7.6, 12, lat);
  e += deccan * (0.85 + 0.3 * fbm(lon * 1.2, lat * 1.2, 3));
  e += (fbm(lon * 4.2 + 9, lat * 4.2, 4) - 0.5) * (0.02 + 0.09 * Math.min(1, e * 1.6));         // rougher where it is higher
  return Math.max(0.0, Math.min(1, e));
}

const RIVERS = [
  { w: 1.5, p: [[78.6, 30.9], [79.5, 29.6], [80.1, 28.1], [81.5, 26.6], [83.0, 25.5], [85.0, 25.6], [87.0, 24.8], [88.4, 24.2], [89.1, 23.1], [89.8, 22.0]] },       // Ganga
  { w: 1.5, p: [[95.0, 29.3], [93.6, 28.4], [92.2, 27.4], [91.0, 26.3], [90.1, 25.9], [89.8, 24.9], [89.7, 23.9], [89.8, 22.4]] },                                  // Brahmaputra
  { w: 1.1, p: [[80.2, 28.5], [80.4, 27.0], [81.6, 26.4], [83.0, 25.5]] },                                                                                          // Ghaghara / Yamuna reach
  { w: 1.0, p: [[77.4, 31.0], [77.5, 29.6], [78.4, 27.2], [79.7, 26.3], [81.6, 25.4]] },                                                                            // Yamuna
  { w: 1.2, p: [[74.5, 32.7], [73.4, 31.0], [72.0, 29.6], [70.2, 27.4], [69.6, 25.4]] },                                                                            // Indus system (Punjab)
  { w: 1.0, p: [[81.7, 22.7], [78.0, 22.6], [75.5, 22.2], [73.5, 21.8], [72.6, 21.6]] },                                                                            // Narmada
  { w: 1.0, p: [[73.5, 19.9], [76.0, 19.2], [79.0, 18.8], [81.5, 17.4], [82.3, 16.7]] },                                                                            // Godavari
  { w: 1.0, p: [[73.7, 17.9], [76.0, 16.2], [78.5, 16.1], [80.9, 16.0], [81.1, 15.8]] },                                                                            // Krishna
  { w: 0.9, p: [[82.0, 20.2], [83.6, 20.9], [85.0, 20.6], [86.7, 20.3]] },                                                                                          // Mahanadi
  { w: 0.9, p: [[75.6, 12.4], [77.5, 12.2], [78.9, 11.2], [79.8, 10.8]] },                                                                                          // Kaveri
  { w: 0.9, p: [[73.2, 21.4], [72.8, 22.3], [72.5, 22.8]] },
];

/** Land colour (0-255 rgb) for a place: dry sand in the Thar, green plains, dark forest on the ghats and north-east, rock and snow up high. */
export function landColour(lon, lat, e, n) {
  const g = (cx, cy, rx, ry) => Math.exp(-(((lon - cx) / rx) ** 2 + ((lat - cy) / ry) ** 2));
  const dry = Math.max(g(71.3, 26.4, 3.2, 2.8), g(70.6, 23.6, 1.8, 1.4), g(77.5, 33.8, 3.4, 2.2) * 0.8, g(67.8, 28.5, 3, 4), g(77.8, 15.4, 2.2, 3.0) * 0.5);
  const wet = Math.max(g(76.4, 10.6, 1.6, 4.2), g(74, 16.5, 0.9, 4.5), g(93, 25.5, 3.6, 2.6), g(87.5, 26.5, 5, 1.0) * 0.6, g(84, 20, 2.6, 2.6) * 0.6, g(92.7, 12, 1.2, 3) * 0.9);
  let r = 120, gg = 150, b = 70;                                                           // plains: fresh green
  const sand = [200, 170, 106], scrub = [158, 150, 92], forest = [46, 104, 58], rock = [128, 120, 108], snow = [244, 247, 250];
  const mixc = (c, k) => { r = mix(r, c[0], k); gg = mix(gg, c[1], k); b = mix(b, c[2], k); };
  mixc(scrub, smooth(0.04, 0.16, e) * (1 - wet) * 0.55);
  mixc(sand, dry * 0.9);
  mixc(forest, wet * 0.85);
  mixc(rock, smooth(0.28, 0.62, e) * (0.7 + 0.3 * n));
  mixc(snow, smooth(0.66 + 0.05 * (1 - n), 0.86, e));
  const t = 0.88 + 0.24 * n; return [r * t, gg * t, b * t];
}

/**
 * Build everything the renderer needs.
 * @returns {{w:number,h:number,height:Float32Array,alb:Uint8Array,nor:Uint8Array,aux:Uint8Array}} RGBA textures (flipped so row 0 is south)
 */
export function buildTerrain(h = 768, hooks = {}) {
  const w = Math.round((h * (BOUNDS.lon1 - BOUNDS.lon0) * KX) / (BOUNDS.lat1 - BOUNDS.lat0));
  const sx = (BOUNDS.lon1 - BOUNDS.lon0) / w, sy = (BOUNDS.lat1 - BOUNDS.lat0) / h;
  const india = rasterRings(INDIA_RINGS, w, h);
  let around = rasterRings([WORLD_LAND.eurasia, SRI_LANKA, WORLD_LAND.sumatra].filter(Boolean), w, h);
  const wet = rasterRings(Object.values(WATER), w, h);
  for (let i = 0; i < around.length; i++) if (wet[i] || india[i]) around[i] = 0;
  around = open(around, w, h, 3);
  const land = new Uint8Array(w * h); for (let i = 0; i < land.length; i++) land[i] = india[i] || around[i] ? 1 : 0;
  const cov = blur(land, w, h, 1, 2), dIn = distanceInside(land, w, h);
  const sea = new Uint8Array(w * h); for (let i = 0; i < sea.length; i++) sea[i] = land[i] ? 0 : 1;
  const dOut = distanceInside(sea, w, h), dIndia = distanceInside(india, w, h);
  const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = india[i] ? 0 : 1; const dNotIndia = distanceInside(inv, w, h);

  const height = new Float32Array(w * h), elev = new Float32Array(w * h), noise = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const lat = BOUNDS.lat1 - (y + 0.5) * sy;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, lon = BOUNDS.lon0 + (x + 0.5) * sx;
      if (!land[i] && dOut[i] > 6) continue;                    // deep sea: nothing to compute
      const e = elevation(lon, lat), ramp = smooth(0, 5, dIn[i]) * 0.9 + 0.1;       // the coast rises from the sea over ~5 px
      elev[i] = e; noise[i] = fbm(lon * 9, lat * 9, 3);
      height[i] = land[i] ? (0.012 + e * ramp) : 0;
    }
    hooks.progress?.(y / h);
  }
  const hs = blur(height, w, h, 1, 1); for (let i = 0; i < hs.length; i++) height[i] = hs[i];

  // rivers: blue lines blended into the albedo
  const river = new Float32Array(w * h);
  for (const rv of RIVERS) for (let k = 1; k < rv.p.length; k++) {
    const [a0, a1] = rv.p[k - 1], [b0, b1] = rv.p[k], steps = Math.ceil(Math.hypot(b0 - a0, b1 - a1) / sx);
    for (let s = 0; s <= steps; s++) {
      const u = s / steps, wob = (fbm((a0 + (b0 - a0) * u) * 5, (a1 + (b1 - a1) * u) * 5, 2) - 0.5) * 0.18;
      const px = ((a0 + (b0 - a0) * u + wob - BOUNDS.lon0) / sx), py = ((BOUNDS.lat1 - (a1 + (b1 - a1) * u + wob)) / sy);
      const rad = rv.w * 1.1;
      for (let yy = Math.floor(py - rad - 1); yy <= py + rad + 1; yy++) for (let xx = Math.floor(px - rad - 1); xx <= px + rad + 1; xx++) {
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const dd = Math.hypot(xx + 0.5 - px, yy + 0.5 - py), v = Math.max(0, 1 - dd / (rad + 0.6)); const j = yy * w + xx; if (v > river[j]) river[j] = v;
      }
    }
  }

  const alb = new Uint8Array(w * h * 4), nor = new Uint8Array(w * h * 4), aux = new Uint8Array(w * h * 4);
  const ex = ((BOUNDS.lon1 - BOUNDS.lon0) * KX) / w / HALF, ey = (BOUNDS.lat1 - BOUNDS.lat0) / h / HALF;   // world size of a pixel
  const H = (x, y) => height[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))] * Z_SCALE;
  for (let y = 0; y < h; y++) {
    const lat = BOUNDS.lat1 - (y + 0.5) * sy, row = h - 1 - y;                // flip: texture row 0 = south
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = (row * w + x) * 4, lon = BOUNDS.lon0 + (x + 0.5) * sx;
      // normal from the height field (y axis of the image points south, so the world dy flips sign)
      let nx = -(H(x + 1, y) - H(x - 1, y)) / (2 * ex), ny = (H(x, y + 1) - H(x, y - 1)) / (2 * ey), nz = 1; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      nor[o] = (nx * 0.5 + 0.5) * 255; nor[o + 1] = (ny * 0.5 + 0.5) * 255; nor[o + 2] = (nz * 0.5 + 0.5) * 255; nor[o + 3] = 255;
      let [r, g, b] = landColour(lon, lat, elev[i], noise[i]);
      const rv = river[i] * smooth(0.0, 0.5, dIn[i]) * (1 - smooth(0.5, 0.9, elev[i]));
      r = mix(r, 52, rv * 0.85); g = mix(g, 118, rv * 0.85); b = mix(b, 168, rv * 0.85);
      const isIndia = india[i] ? 1 : 0;
      if (!isIndia) { const lum = 0.3 * r + 0.59 * g + 0.11 * b; r = mix(r, lum, 0.5) * 0.74; g = mix(g, lum, 0.5) * 0.74; b = mix(b, lum, 0.5) * 0.76; }   // neighbours stay quiet
      alb[o] = Math.min(255, r); alb[o + 1] = Math.min(255, g); alb[o + 2] = Math.min(255, b); alb[o + 3] = Math.min(255, cov[i] * 255);
      // aux: R shallow-water amount, G is India, B elevation, A the glowing border of India
      const shallow = 1 - Math.min(1, Math.max(0, dOut[i] - 1) / 34), edge = isIndia ? Math.exp(-dIndia[i] / 1.6) : Math.exp(-Math.max(0, dNotIndia[i]) / 1.6) * (land[i] ? 1 : 0.0);
      aux[o] = Math.pow(shallow, 1.6) * 255; aux[o + 1] = isIndia * 255; aux[o + 2] = elev[i] * 255; aux[o + 3] = Math.min(1, edge * (isIndia ? 1 : 0.0)) * 255;
    }
  }
  return { w, h, height, alb, nor, aux, india };
}

/** Bilinear height (world units) at world x,y from a built terrain. */
export function heightAtWorld(t, x, y) {
  const u = (x + WORLD_HALF_X) / (2 * WORLD_HALF_X) * t.w - 0.5, v = (1 - (y + 1) / 2) * t.h - 0.5;
  const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, g = (a, b) => t.height[Math.max(0, Math.min(t.h - 1, b)) * t.w + Math.max(0, Math.min(t.w - 1, a))];
  return mix(mix(g(x0, y0), g(x0 + 1, y0), fx), mix(g(x0, y0 + 1), g(x0 + 1, y0 + 1), fx), fy) * Z_SCALE;
}
