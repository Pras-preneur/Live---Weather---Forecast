/**
 * Pseudo-depth for a flat cut-out illustration, so it can be lit and tilted like a 3D relief.
 * Pure (typed arrays in, typed array out), so it is unit-tested and also runs in the browser.
 *
 * Idea: things nearer the middle of a silhouette are thicker, so height follows distance-from-the-edge with a
 * rounded profile; brighter pixels (faces, hands, jewellery catch the light) are nudged forward a little.
 */
const INF = 1e9;

/** Chamfer distance (3-4 weights) from every inside pixel to the nearest outside pixel. Returns Float32Array in pixels. */
export function distanceInside(mask, w, h) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? INF : 0;
  const A = 3, B = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!d[i]) continue; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + A);
    if (y > 0) { v = Math.min(v, d[i - w] + A); if (x > 0) v = Math.min(v, d[i - w - 1] + B); if (x < w - 1) v = Math.min(v, d[i - w + 1] + B); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; if (!d[i]) continue; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + A);
    if (y < h - 1) { v = Math.min(v, d[i + w] + A); if (x < w - 1) v = Math.min(v, d[i + w + 1] + B); if (x > 0) v = Math.min(v, d[i + w - 1] + B); }
    d[i] = v;
  }
  for (let i = 0; i < d.length; i++) d[i] = d[i] >= INF ? 0 : d[i] / A;   // edge pixels are 1, so the outside stays 0
  return d;
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
  return out;
}

/**
 * @param {Uint8Array|Uint8ClampedArray} alpha  w*h silhouette alpha (0-255)
 * @param {Uint8Array|Uint8ClampedArray} [luma] w*h brightness (0-255), optional
 * @param {{radius?:number, detail?:number, blur?:number, threshold?:number}} opt radius = px over which the profile rises
 * @returns {Uint8Array} depth 0 (outside / far) .. 255 (nearest)
 */
export function buildDepth(alpha, w, h, luma = null, { radius = 22, detail = 0.22, blur = 2, threshold = 90 } = {}) {
  const mask = new Uint8Array(w * h); for (let i = 0; i < mask.length; i++) mask[i] = alpha[i] > threshold ? 1 : 0;
  const dt = luma ? detail : 0, d = distanceInside(mask, w, h), prof = new Float32Array(w * h);
  for (let i = 0; i < prof.length; i++) {
    if (!mask[i]) continue;
    const t = Math.min(1, d[i] / radius), round = 1 - (1 - t) * (1 - t);                // quick rise, flat top
    prof[i] = Math.min(1, (1 - dt) * round + (luma ? dt * (luma[i] / 255) * (0.35 + 0.65 * t) : 0));
  }
  const sm = blur > 0 ? boxBlur(prof, w, h, blur) : prof, out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.max(0, Math.min(1, mask[i] || sm[i] > 0.02 ? sm[i] : 0)) * 255);
  return out;
}

/** Downscale an RGBA ImageData-like buffer's channels into alpha + luma planes (nearest, for speed). */
export function planes(rgba, w, h) {
  const a = new Uint8Array(w * h), l = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < a.length; i++, j += 4) { a[i] = rgba[j + 3]; l[i] = (rgba[j] * 0.3 + rgba[j + 1] * 0.59 + rgba[j + 2] * 0.11) | 0; }
  return { alpha: a, luma: l };
}
