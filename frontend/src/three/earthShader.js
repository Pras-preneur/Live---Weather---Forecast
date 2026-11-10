/**
 * GLSL for the hero Earth (kept apart from the three.js glue so it can be compiled and rendered stand-alone in tests).
 *
 * Why procedural: the land/sea mask is the only painted texture. Everything else (terrain, biomes, relief, coast
 * detail, ocean depth, clouds, cloud shadows, sun glint, twilight, atmosphere) is computed per pixel from 3D noise
 * in object space, so it stays sharp at any zoom level instead of blurring like a fixed-size texture.
 * Drop real NASA textures in public/textures (earth-day.jpg, earth-night.jpg) and uPhotoOn takes over the colour.
 *
 * The strings use three.js's ShaderMaterial conventions (varying, texture2D, gl_FragColor). Pass `defines: { OCT }`.
 */
const NOISE = /* glsl */ `
uniform float uR;                                  // Earth radius in screen pixels (detail fades out before it would alias)
float hash3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float fbmF(vec3 p, float freq){
  float lim = log2(6.2832 * uR / (2.5 * freq));        // octaves whose wavelength is still >= 2.5 px
  float a = 0.5, s = 0.0, ws = 0.0;
  for (int i = 0; i < OCT; i++) { float w = clamp(lim - float(i), 0.0, 1.0); s += a * w * vnoise(p); ws += a * w; p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
  return s / max(ws, 0.0001);
}
vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
float blob(vec2 ll, vec2 c, vec2 sg){ vec2 d = (ll - c) / sg; d.x = (mod(d.x * sg.x + 180.0 + 360.0, 360.0) - 180.0) / sg.x; return exp(-dot(d, d)); }
// terrain height at an object-space point (noise plus the big ranges, which are placed by lat/lon)
float terrain(vec3 n, vec2 ll){
  float e = fbmF(n * 6.0, 6.0) * 0.72 + fbmF(n * 24.0, 24.0) * 0.28;
  e += 0.4 * blob(ll, vec2(88.0, 31.0), vec2(14.0, 6.0)) + 0.5 * blob(ll, vec2(-70.0, -18.0), vec2(5.0, 22.0)) + 0.4 * blob(ll, vec2(-112.0, 44.0), vec2(8.0, 12.0))
     + 0.3 * blob(ll, vec2(10.0, 46.5), vec2(7.0, 2.5)) + 0.26 * blob(ll, vec2(39.0, 9.0), vec2(5.0, 6.0)) + 0.2 * blob(ll, vec2(74.0, 15.0), vec2(1.6, 5.5));
  return e;
}
// cloud density at an object-space point (rotY so the cloud shell can drift independently of the ground)
float cloudDen(vec3 p, float rot, float t){
  vec3 q = rotY(p, rot) * 2.1;
  float w = fbmF(q * 1.25 + vec3(0.0, t * 0.012, 0.0), 2.6);
  float c = fbmF(q + w * 1.7, 2.1);
  float belt = 0.75 + 0.45 * sin(p.y * 7.0);            // bands: thicker in the tropics and storm tracks
  return smoothstep(0.56, 0.86, c * belt);
}
`;

export const earthVertex = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vVN;
void main(){
  vUv = uv; vN = normal;
  vVN = normalize(mat3(viewMatrix * modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

export const earthFragment = /* glsl */ `
uniform sampler2D uMask; uniform sampler2D uNight; uniform sampler2D uPhoto;
uniform vec3 uSunV; uniform vec3 uSunO;      // sun direction in view space / object space
uniform float uGlow, uTime, uPhotoOn, uCloudRot, uCloudAmt;
varying vec2 vUv; varying vec3 vN; varying vec3 vVN;
${NOISE}
void main(){
  vec3 n = normalize(vN);
  vec2 ll = vec2(vUv.x * 360.0 - 180.0, vUv.y * 180.0 - 90.0);
  float aLat = abs(ll.y);

  // ---- land / sea: painted mask + fractal coastline
  float m = texture2D(uMask, vUv).r;
  float coast = fbmF(n * 38.0, 38.0);
  float land = smoothstep(0.44, 0.56, m + (coast - 0.5) * 0.16);
  float shelf = texture2D(uMask, vUv, 4.0).r;

  // ---- terrain height: noise plus real ranges
  float elev = terrain(n, ll);

  // ---- biomes
  float desert = clamp(blob(ll, vec2(12.0, 23.0), vec2(26.0, 8.0)) + blob(ll, vec2(45.0, 25.0), vec2(9.0, 7.0)) + blob(ll, vec2(70.5, 27.0), vec2(4.5, 3.0))
               + blob(ll, vec2(104.0, 42.0), vec2(14.0, 5.0)) + blob(ll, vec2(133.0, -25.0), vec2(14.0, 8.0)) + blob(ll, vec2(22.0, -23.0), vec2(8.0, 6.0))
               + blob(ll, vec2(-69.0, -24.0), vec2(2.5, 5.0)) + blob(ll, vec2(-112.0, 33.0), vec2(8.0, 5.0)), 0.0, 1.0);
  float forest = clamp(blob(ll, vec2(-62.0, -4.0), vec2(15.0, 9.0)) + blob(ll, vec2(22.0, 0.0), vec2(11.0, 7.0)) + blob(ll, vec2(108.0, 4.0), vec2(13.0, 8.0))
               + blob(ll, vec2(93.0, 25.0), vec2(6.0, 4.0)) + blob(ll, vec2(80.0, 60.0), vec2(55.0, 8.0)) + blob(ll, vec2(-100.0, 58.0), vec2(30.0, 7.0))
               + blob(ll, vec2(76.5, 11.0), vec2(2.0, 4.0)), 0.0, 1.0);
  float icecap = max(smoothstep(64.0, 76.0, aLat), blob(ll, vec2(-40.0, 73.0), vec2(14.0, 6.0)));

  vec3 grass = vec3(0.22, 0.30, 0.14), savanna = vec3(0.40, 0.37, 0.21), forestC = vec3(0.05, 0.15, 0.08);
  vec3 desertC = vec3(0.66, 0.52, 0.31), rock = vec3(0.34, 0.31, 0.28), tundra = vec3(0.38, 0.4, 0.34);
  vec3 c = mix(grass, savanna, smoothstep(0.42, 0.7, fbmF(n * 3.0 + 8.0, 3.0)));
  c = mix(c, forestC, clamp(forest + 0.35 * smoothstep(0.58, 0.78, fbmF(n * 4.0 + 3.0, 4.0)) * (1.0 - desert), 0.0, 1.0));
  c = mix(c, desertC * (0.85 + 0.3 * fbmF(n * 14.0, 14.0)), desert);
  c = mix(c, tundra, smoothstep(50.0, 66.0, aLat) * 0.7);
  c = mix(c, rock, smoothstep(0.5, 0.78, elev));
  float snowLine = 1.0 - 0.3 * smoothstep(10.0, 60.0, aLat);
  c = mix(c, vec3(0.93, 0.96, 1.0), max(smoothstep(snowLine, snowLine + 0.14, elev), icecap));
  c *= 0.88 + 0.24 * fbmF(n * 70.0, 70.0);                                    // fine grain, visible only when zoomed in

  // ---- ocean: depth from distance to the coast, sea ice near the poles
  vec3 deep = vec3(0.006, 0.04, 0.12), shallow = vec3(0.03, 0.30, 0.42);
  vec3 sea = mix(deep, shallow, pow(smoothstep(0.0, 0.7, shelf), 1.2) * 0.9 + 0.1 * fbmF(n * 12.0, 12.0));
  sea = mix(sea, vec3(0.8, 0.88, 0.95), smoothstep(72.0, 82.0, aLat) * 0.9);
  vec3 albedo = mix(sea, c, land);
  vec3 ph = texture2D(uPhoto, vUv).rgb;
  albedo = mix(albedo, ph, uPhotoOn);

  // ---- clouds (shadows fall away from the sun)
  float cl = cloudDen(n, uCloudRot, uTime) * uCloudAmt;
  float shadow = cloudDen(normalize(n - uSunO * 0.035), uCloudRot, uTime) * uCloudAmt;

  // ---- light
  vec3 N = normalize(vVN);
  float d = dot(N, uSunV);
  float k = smoothstep(-0.1, 0.16, d);                                // day amount
  // relief: slope of the terrain towards the sun, from a short finite difference (no screen-space derivatives: those are blocky)
  vec3 lt = uSunO - n * dot(uSunO, n);
  float eps = 0.9 / uR;
  vec3 n2 = normalize(n + lt * eps);
  float slope = (elev - terrain(n2, ll + vec2(lt.x * 0.0, 0.0))) / eps;
  float relief = clamp(slope * 0.05, -0.3, 0.3) * land;
  vec3 col = albedo * (1.0 - 0.38 * shadow * k) * (0.03 + 1.1 * max(d, 0.0) + relief * k);

  // sun glint on open water, soft sheen on all of it
  vec3 hv = normalize(uSunV + vec3(0.0, 0.0, 1.0));
  float sp = pow(max(dot(N, hv), 0.0), 110.0) * 0.95 + pow(max(dot(N, hv), 0.0), 14.0) * 0.1;
  col += vec3(1.0, 0.96, 0.88) * sp * (1.0 - land) * (1.0 - cl) * smoothstep(0.0, 0.2, d) * (1.0 - uPhotoOn * 0.4);

  // night side: city lights on land, faint starlit ocean
  vec3 lights = max(texture2D(uNight, vUv).rgb - vec3(0.12, 0.16, 0.28), 0.0) * 2.2 * (1.0 - cl * 0.7);   // city glows only, not the land silhouette
  col += lights * (1.0 - k) + deep * 0.5 * (1.0 - k);

  // twilight band and the thin blue limb
  float rim = pow(1.0 - max(N.z, 0.0), 3.0);
  col += vec3(1.0, 0.42, 0.18) * exp(-pow(d / 0.1, 2.0)) * 0.1 * (0.4 + land);
  col += vec3(0.30, 0.58, 1.0) * rim * (0.16 + 0.9 * smoothstep(-0.3, 0.45, d)) * uGlow;
  gl_FragColor = vec4(col, 1.0);
}`;

export const cloudFragment = /* glsl */ `
uniform vec3 uSunV; uniform float uTime, uCloudRot, uCloudAmt;
varying vec2 vUv; varying vec3 vN; varying vec3 vVN;
${NOISE}
void main(){
  float a = cloudDen(normalize(vN), uCloudRot, uTime) * uCloudAmt;
  vec3 N = normalize(vVN);
  float d = dot(N, uSunV);
  float lit = 0.02 + 1.0 * smoothstep(-0.12, 0.5, d);
  vec3 col = vec3(1.0, 0.985, 0.96) * lit;
  col += vec3(1.0, 0.5, 0.25) * exp(-pow(d / 0.12, 2.0)) * 0.12;       // sunset-tinted tops at the terminator
  float edge = 1.0 - 0.45 * pow(1.0 - max(N.z, 0.0), 2.0);
  gl_FragColor = vec4(col, a * 0.9 * edge * (0.12 + 0.88 * smoothstep(-0.25, 0.12, d)));
}`;

export const atmoVertex = /* glsl */ `
varying vec3 vN;
void main(){ vN = normalize(mat3(viewMatrix * modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;
export const atmoFragment = /* glsl */ `
uniform float uK; uniform vec3 uSunV; varying vec3 vN;
void main(){
  float i = pow(clamp(-vN.z / 0.5, 0.0, 1.0), 3.0);
  float day = smoothstep(-0.55, 0.55, dot(vN, uSunV));
  vec3 c = mix(vec3(0.1, 0.2, 0.55), vec3(0.32, 0.62, 1.0), day) + vec3(0.5, 0.2, 0.05) * exp(-pow(dot(vN, uSunV) / 0.25, 2.0)) * 0.35;
  gl_FragColor = vec4(c * i * uK * (0.3 + 0.7 * day), 1.0);
}`;
