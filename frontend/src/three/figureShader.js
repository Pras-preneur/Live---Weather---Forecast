/**
 * The hero figure as a lit relief. The artwork is a flat cut-out; a pseudo-depth map (utils/depth.js) turns it into a
 * displaced mesh that can tilt in perspective, with lighting computed from the depth gradient (key light, rim light,
 * a cool glow from the Earth held in the palm) and a gentle robe sway. ShaderMaterial conventions as in earthShader.js.
 */
export const figureVertex = /* glsl */ `
uniform sampler2D uDepth; uniform float uTime, uRelief; uniform vec2 uSway;
varying vec2 vUv;
void main(){
  vUv = uv;
  float d = texture2D(uDepth, uv).r;
  vec3 p = position;
  float low = smoothstep(0.62, 0.0, uv.y);                       // the lower body (robes) sways, the head hardly moves
  p.x += sin(uTime * 1.25 + uv.y * 6.0) * uSway.x * low;
  p.y += sin(uTime * 0.9 + uv.x * 5.0) * uSway.y * low;
  p.z += d * uRelief;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;

export const figureFragment = /* glsl */ `
uniform sampler2D uTex; uniform sampler2D uDepth;
uniform vec2 uTexel, uLook, uPalm; uniform float uTime, uOpacity; uniform mat3 uRot;
varying vec2 vUv;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
  float d0 = texture2D(uDepth, vUv).r;
  vec2 uv = vUv + uLook * (d0 - 0.4) * 0.018;                              // parallax inside the silhouette
  vec4 c = texture2D(uTex, uv);

  // 1. soften the drawn ink lines: they become soft creases (ambient occlusion) instead of outlines
  vec3 blur = vec3(0.0); float bw = 0.0;
  for (int i = 0; i < 12; i++) {                                           // fill each ink pixel from the nearby non-ink colour
    float a = float(i) * 0.5236, r = (i < 6 ? 2.0 : 4.2); vec2 o = vec2(cos(a), sin(a)) * uTexel * r; vec4 s = texture2D(uTex, uv + o);
    float w = s.a * smoothstep(0.13, 0.42, lum(s.rgb)); blur += s.rgb * w; bw += w;
  }
  float l = lum(c.rgb), ink = smoothstep(0.36, 0.1, l) * c.a;
  vec3 albedo = bw > 0.05 ? mix(c.rgb, blur / bw, ink * 0.92) : c.rgb;
  vec3 around = (texture2D(uTex, uv + vec2(uTexel.x, 0.0)).rgb + texture2D(uTex, uv - vec2(uTexel.x, 0.0)).rgb + texture2D(uTex, uv + vec2(0.0, uTexel.y)).rgb + texture2D(uTex, uv - vec2(0.0, uTexel.y)).rgb) * 0.25;
  albedo += clamp(c.rgb - around, -0.12, 0.12) * 0.5 * (1.0 - ink);                                  // crisper fine detail (face, jewellery, garland)
  albedo = clamp(mix(vec3(lum(albedo)), albedo, 1.12), 0.0, 1.0);                                    // truer, richer colour: deeper blue skin, warmer gold
  float crease = 1.0 - 0.3 * ink;

  // 2. surface normal from the depth relief plus fine skin / cloth grain
  float dx = texture2D(uDepth, uv + vec2(uTexel.x, 0.0)).r - texture2D(uDepth, uv - vec2(uTexel.x, 0.0)).r;
  float dy = texture2D(uDepth, uv + vec2(0.0, uTexel.y)).r - texture2D(uDepth, uv - vec2(0.0, uTexel.y)).r;
  float sat = (max(albedo.r, max(albedo.g, albedo.b)) - min(albedo.r, min(albedo.g, albedo.b))) / max(max(albedo.r, max(albedo.g, albedo.b)), 0.001);
  float skin = smoothstep(0.0, 0.06, albedo.b - albedo.r) * c.a;                    // blue skin
  float warm = smoothstep(0.02, 0.1, albedo.r - albedo.b);                          // gold and cloth
  float metal = warm * smoothstep(0.42, 0.62, sat) * smoothstep(0.42, 0.7, l);       // bangles, armlets, jewellery
  vec2 px = uv / uTexel;
  float grain = vnoise(px * 0.9) - 0.5, weave = vnoise(vec2(px.x * 0.5, px.y * 2.2)) - 0.5;
  vec3 nl = normalize(vec3(-dx * 9.0 + grain * 0.09 * skin + weave * 0.1 * warm, -dy * 9.0 + grain * 0.09 * skin, 1.0));
  vec3 n = normalize(uRot * nl);
  vec3 V = vec3(0.0, 0.0, 1.0), L = normalize(vec3(-0.5, 0.55, 0.68)), H = normalize(L + V);

  // 3. self-shadowing: march a few steps toward the light across the depth map (the arm shades the chest, the knee the robe)
  vec2 ld = normalize(L.xy); float occ = 0.0;
  for (int i = 1; i <= 7; i++) { float t = float(i) / 7.0; float dd = texture2D(uDepth, uv + ld * t * 0.07 * vec2(1.0, uTexel.x / uTexel.y)).r; occ += smoothstep(0.0, 0.06, dd - (d0 + t * 0.2)); }
  float shadow = 1.0 - 0.5 * clamp(occ / 3.5, 0.0, 1.0);

  float diff = max(dot(n, L), 0.0), wrap = clamp((dot(n, L) + 0.45) / 1.45, 0.0, 1.0);
  float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.4);
  float ao = crease * (0.78 + 0.22 * smoothstep(0.0, 0.4, d0));

  // 4. materials
  vec3 col = albedo * (0.22 + 0.2 * (0.5 + 0.5 * n.y)) * ao;                       // sky ambient
  vec3 key = albedo * mix(wrap, diff, 0.55) * 0.9 * shadow;
  col += key * ao;
  col += vec3(0.5, 0.1, 0.08) * skin * pow(1.0 - diff, 3.0) * wrap * 0.1 * shadow;   // skin scatters warm light at the shadow edge
  col += vec3(0.5, 0.74, 1.0) * rim * 0.3 * c.a;                                      // cool rim from the blue sky behind
  float sp = pow(max(dot(n, H), 0.0), 18.0);
  col += vec3(0.75, 0.88, 1.0) * sp * skin * 0.16 * shadow;                           // skin sheen
  float spm = pow(max(dot(n, H), 0.0), 70.0) + 0.35 * pow(max(dot(n, normalize(vec3(0.6, -0.2, 0.8))), 0.0), 30.0);
  col += (albedo * 0.6 + vec3(0.55, 0.45, 0.25)) * spm * metal * 1.1 * shadow;        // polished gold
  col += vec3(0.95, 0.85, 0.65) * pow(rim, 1.6) * warm * 0.1;                         // satin sheen on the robe
  float pg = exp(-pow(length((uv - uPalm) * vec2(1.0, 0.9)) / 0.2, 2.0));            // light from the Earth in his palm
  col += vec3(0.55, 0.78, 1.0) * pg * (0.14 + 0.05 * sin(uTime * 1.7)) * c.a * (0.5 + 0.5 * diff);

  col = vec3(1.0) - exp(-col * 1.2);                                                 // filmic shoulder: brighter without clipping
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.15);                                  // a touch more contrast
  // 5. a light golden stroke just outside the silhouette, with a faint warm glow beyond it
  float near = 0.0, far = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5236; vec2 dir = vec2(cos(a), sin(a)) * uTexel;
    near = max(near, texture2D(uTex, vUv + dir * 2.2).a); far = max(far, texture2D(uTex, vUv + dir * 6.5).a);
  }
  float line = clamp(near - c.a, 0.0, 1.0), glow = clamp(far - near, 0.0, 1.0) * (1.0 - c.a);
  vec3 gold = vec3(1.0, 0.84, 0.5);
  float shimmer = 0.88 + 0.12 * sin(uTime * 1.3 + vUv.y * 9.0);
  col = mix(col, gold, line * 0.9 * shimmer);                                         // the stroke
  col += gold * line * 0.25;
  float fade = smoothstep(0.04, 0.26, vUv.y);                                          // dissolve into the ground
  float alpha = max(c.a, max(line * 0.95, glow * 0.22 * shimmer));
  gl_FragColor = vec4(mix(col, gold * 0.9, glow * (1.0 - c.a)), alpha * fade * uOpacity);
}`;
