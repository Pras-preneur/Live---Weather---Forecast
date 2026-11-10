/**
 * Smoke / fog strips, painted once on a canvas and used as CSS backgrounds (data URL).
 * Built from domain-warped fractal noise that is periodic in x, so the strip tiles seamlessly while it drifts.
 * Greyscale on purpose: the sky is black, so the smoke reads as lit vapour rather than coloured fog.
 */
import { mulberry32 } from '../utils/geo.js';

const cache = new Map();
/** Same as cloudDataUrl but drawn once per option set (the sky and the hero share the textures). */
export function cachedCloud(opts = {}) { const k = JSON.stringify(opts); if (!cache.has(k)) cache.set(k, cloudDataUrl(opts)); return cache.get(k); }

/** Periodic value noise factory: lattice of random values, wraps every `period` cells horizontally. */
export function makeNoise(seed, period) {
  const rnd = mulberry32(seed), N = 256, v = new Float32Array(N * N).map(() => rnd());
  const at = (x, y) => v[((y & 255) << 8) | (((x % period) + period) % period & 255)];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

export function cloudDataUrl({ w = 1024, h = 320, seed = 5, tint = [226, 230, 238], density = 0.55, scale = 4 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  const per = scale * 2; // lattice period in cells of the base octave (octave k uses per * 2^k, still integral)
  const n0 = makeNoise(seed, per), n1 = makeNoise(seed + 1, per * 2), n2 = makeNoise(seed + 2, per * 4), n3 = makeNoise(seed + 3, per * 8);
  const fbm = (x, y) => (n0(x, y) * 0.5 + n1(x * 2, y * 2) * 0.25 + n2(x * 4, y * 4) * 0.125 + n3(x * 8, y * 8) * 0.0625) / 0.9375;
  for (let j = 0; j < h; j++) {
    const v = j / h, edge = Math.sin(Math.PI * v) ** 1.4;            // fade out towards the top and bottom of the strip
    for (let i = 0; i < w; i++) {
      const u = (i / w) * per, y = v * (per * h / w) * 1.6;
      const wx = fbm(u + 3.1, y + 1.7) * 2.2, wy = fbm(u + 8.3, y + 4.9) * 1.4;      // warp: drags the noise into wisps
      const n = fbm(u + wx * 0.9, y + wy * 0.9);
      const a = Math.min(1, Math.max(0, (n - (1 - density) * 0.82) / 0.36)) ** 1.6 * edge;
      const k = (j * w + i) * 4; d[k] = tint[0]; d[k + 1] = tint[1]; d[k + 2] = tint[2]; d[k + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
