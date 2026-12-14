/**
 * Gold India borders with travelling light pulses (REF A/B language). Pure geometry + shader text, no Three.js import,
 * so the maths is unit-tested and the same strings feed the ShaderMaterial in heroEarth.js.
 * NOTE: INDIA_RINGS is a schematic outline. Swap in an official / well-maintained GeoJSON (state borders) via `ringsFromGeoJSON`.
 */
export const GOLD = { base: [0.78, 0.58, 0.16], hot: [1.0, 0.88, 0.5] };

/** Cumulative arc length (0..1) along a closed ring of {lon,lat} pairs measured on the sphere's surface (haversine-ish, radians). */
export function ringProgress(ring) {
  const rad = Math.PI / 180, n = ring.length, d = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    const [lo1, la1] = ring[i - 1], [lo2, la2] = ring[i % n];
    const dl = (lo2 - lo1) * rad, dp = (la2 - la1) * rad;
    const a = Math.sin(dp / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(dl / 2) ** 2;
    d[i] = d[i - 1] + 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  const total = d[n] || 1;
  return { s: d.map((v) => v / total), total };
}

/** Brightness 0..1 of a pulse train at arc position s (0..1) and time t (seconds). */
export function pulseAt(s, t, { speed = 0.11, count = 2, width = 0.035, floor = 0 } = {}) {
  let best = 0;
  for (let k = 0; k < count; k++) {
    const head = (((t * speed + k / count) % 1) + 1) % 1;
    let d = head - s; d -= Math.floor(d + 0.5);          // wrapped signed distance, -0.5..0.5
    const behind = d >= 0 ? d : -d * 6;                  // short bright lead, long fading tail trails behind the head
    best = Math.max(best, Math.exp(-((behind / width) ** 2)));
  }
  return floor + (1 - floor) * best;
}

/** Quality tier → what the Earth should build. Falls back to 'medium' for unknown input. */
export function earthParams(tier) {
  const t = typeof tier === 'object' && tier ? tier : { texture: 2048, particles: 0.4, dprCap: 1.5, post: false };
  const w = Math.min(8192, Math.max(1024, t.texture || 2048));
  return {
    maskW: Math.min(w, 4096), maskH: Math.min(w, 4096) / 2,    // procedural paint is capped at 4K; photo maps (ktx2/jpg) can use the full tier size
    nightW: Math.max(1024, Math.min(w, 4096) / 2), nightH: Math.max(512, Math.min(w, 4096) / 4),
    photoW: w, dprCap: t.dprCap || 1.5, bloom: !!t.post, sphereSeg: w >= 4096 ? 128 : w >= 2048 ? 96 : 64,
    pulses: w >= 4096 ? 3 : w >= 2048 ? 2 : 1,
  };
}

/** Convert GeoJSON (Polygon / MultiPolygon / FeatureCollection) into [[lon,lat],...] rings. */
export function ringsFromGeoJSON(gj) {
  const out = [];
  const poly = (coords) => coords.forEach((r) => out.push(r.map(([lo, la]) => [lo, la])));
  const geom = (g) => { if (!g) return; if (g.type === 'Polygon') poly(g.coordinates); else if (g.type === 'MultiPolygon') g.coordinates.forEach(poly); else if (g.type === 'GeometryCollection') g.geometries.forEach(geom); };
  if (gj?.type === 'FeatureCollection') gj.features.forEach((f) => geom(f.geometry)); else if (gj?.type === 'Feature') geom(gj.geometry); else geom(gj);
  return out;
}

export const BORDER_VERT = `
attribute float aS; varying float vS; varying float vFacing;
void main(){ vS = aS; vec4 w = modelMatrix * vec4(position,1.0); vFacing = normalize(mat3(modelMatrix) * normalize(position)).z;
  gl_Position = projectionMatrix * viewMatrix * w; }`;

export const BORDER_FRAG = `
precision highp float; varying float vS; varying float vFacing;
uniform float uTime, uOpacity, uSpeed, uWidth, uCount; uniform vec3 uBase, uHot;
void main(){
  float p = 0.0;
  for (int k = 0; k < 4; k++) { if (float(k) >= uCount) break;
    float head = fract(uTime * uSpeed + float(k) / uCount); float d = head - vS; d -= floor(d + 0.5);
    float b = d >= 0.0 ? d : -d * 6.0; p = max(p, exp(-pow(b / uWidth, 2.0))); }
  float fade = smoothstep(-0.05, 0.25, vFacing);
  vec3 c = mix(uBase, uHot, p); float a = (0.55 + 0.45 * p) * uOpacity * fade;
  gl_FragColor = vec4(c * (1.0 + 0.8 * p), a); }`;
