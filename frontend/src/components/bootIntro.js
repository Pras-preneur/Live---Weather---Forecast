/**
 * Opening animation: a lit, textured Earth turns from the Atlantic to India, pushes in, and dissolves into the app.
 * The map is painted from the same coastline data as the in-app globe; India is outlined in gold.
 * Runs on the GPU, lasts under 3 s, plays once per session, and any click or key skips it.
 */
import { glQuad, NOISE } from './glfx.js';
import { paintDay, paintNight } from '../three/earthTexture.js';
import { INDIA_RINGS } from '../data/landData.js';

const KEY = 'wip.boot';
const LENGTH = 2.8;

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uT, uLon, uLat, uR, uFade;
uniform sampler2D uDay, uNight;
${NOISE}
const float PI = 3.14159265;
void main(){
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  vec3 col = vec3(0.004, 0.008, 0.022) + vec3(0.02, 0.05, 0.12) * fbm(p * 2.2 + 4.0) * 0.6;
  col += stars(p * 38.0, 0.9) * 0.7 + stars(p * 90.0 + 5.0, 0.93) * 0.35;
  float r = length(p) / uR;
  vec3 sun = normalize(vec3(-0.55, 0.45, 0.72));
  if (r < 1.0) {
    vec3 n = vec3(p / uR, sqrt(1.0 - r * r));
    float cl = cos(uLat), sl = sin(uLat);
    vec3 w = vec3(n.x, n.y * cl + n.z * sl, -n.y * sl + n.z * cl);
    float lat = asin(clamp(w.y, -1.0, 1.0)), lon = atan(w.x, w.z) + uLon;
    vec2 uv = vec2(fract(lon / (2.0 * PI) + 0.5), 0.5 - lat / PI);
    vec3 day = texture2D(uDay, uv).rgb, night = texture2D(uNight, uv).rgb;
    float land = smoothstep(0.0, 0.12, day.g - day.b + 0.1);
    day *= 0.82 + 0.36 * fbm(uv * vec2(420.0, 210.0));
    float d = dot(n, sun), lit = smoothstep(-0.18, 0.45, d);
    float clouds = smoothstep(0.52, 0.82, fbm(uv * vec2(18.0, 11.0) + vec2(uT * 0.03, 0.0) + fbm(uv * 26.0)));
    vec3 surf = mix(night * 1.5, day * (0.25 + 1.05 * max(d, 0.0)), lit);
    float spec = pow(max(dot(reflect(-sun, n), vec3(0.0, 0.0, 1.0)), 0.0), 40.0) * (1.0 - land);
    surf += vec3(1.0, 0.85, 0.6) * spec * 0.55;
    surf = mix(surf, vec3(0.93, 0.95, 1.0) * (0.08 + 0.95 * max(d, 0.0)), clouds * 0.62);
    surf += vec3(0.25, 0.55, 1.0) * pow(1.0 - n.z, 2.6) * (0.25 + lit);
    col = mix(col, surf, smoothstep(1.0, 0.992, r));
  }
  float halo = exp(-max(r - 1.0, 0.0) * 17.0) * step(0.99, r);
  float side = 0.35 + 0.65 * clamp(dot(normalize(p + 1e-5), sun.xy) * 0.8 + 0.5, 0.0, 1.0);
  col += vec3(0.22, 0.5, 1.0) * halo * side * 0.9;
  col += vec3(1.0, 0.72, 0.42) * 0.12 * exp(-length(p - vec2(-0.75, 0.55)) * 3.2);
  col = col / (1.0 + col * 0.12);
  gl_FragColor = vec4(col * uFade, uFade);
}`;

const ease = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const clamp = (x) => Math.min(1, Math.max(0, x));

export const bootSeen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } };

export function playBootIntro({ tier = 'high' } = {}) {
  const root = document.documentElement;
  const el = document.createElement('div');
  el.setAttribute('role', 'presentation');
  el.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#01030a;cursor:pointer';
  const cv = document.createElement('canvas'); cv.style.cssText = 'width:100%;height:100%;display:block';
  const label = document.createElement('div');
  label.style.cssText = 'position:absolute;left:0;right:0;bottom:9%;text-align:center;color:#eaf0ff;font:600 15px "Space Grotesk",system-ui,sans-serif;letter-spacing:.34em;opacity:0';
  label.textContent = 'PREPARED INDIA';
  el.append(cv, label);
  const fx = glQuad(cv, FRAG, { alpha: true });
  if (!fx) return;                                                     // no WebGL: go straight to the app
  root.dataset.intro = 'playing';
  document.body.append(el);
  try { sessionStorage.setItem(KEY, '1'); } catch { /* plays again next load */ }

  const { gl } = fx;
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE), w = tier === 'low' || max < 2048 ? 1024 : 2048;
  const upload = (unit, name, paint, outline) => {
    const c = document.createElement('canvas'); c.width = w; c.height = w / 2; paint(c);
    if (outline) {
      const g = c.getContext('2d'); g.strokeStyle = '#ffd27a'; g.lineWidth = w / 900; g.shadowColor = '#ffb43c'; g.shadowBlur = w / 220; g.beginPath();
      for (const ring of INDIA_RINGS) { ring.forEach(([lon, lat], i) => g[i ? 'lineTo' : 'moveTo'](((lon + 180) / 360) * w, ((90 - lat) / 180) * (w / 2))); g.closePath(); }
      g.stroke();
    }
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.uniform1i(fx.u(name), unit);
  };
  upload(0, 'uDay', paintDay, true);
  upload(1, 'uNight', paintNight, false);

  const dpr = Math.min(window.devicePixelRatio || 1, tier === 'low' ? 1 : 1.5);
  let t = 0, last = 0, raf = 0, done = false;
  const finish = () => {
    if (done) return; done = true;
    cancelAnimationFrame(raf); el.remove(); fx.destroy();
    removeEventListener('keydown', skip);
    root.dataset.intro = 'done'; document.dispatchEvent(new Event('intro:done'));
  };
  const skip = () => { t = Math.max(t, LENGTH - 0.3); };
  el.addEventListener('click', skip); addEventListener('keydown', skip);
  const frame = (now) => {
    // Time advances by at most 1/30 s per frame, so a busy first load slows the move down instead of making it jump.
    t += last ? Math.min(1 / 30, (now - last) / 1000) : 0; last = now;
    const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
    if (cv.width !== W || cv.height !== H) fx.size(W, H);
    const turn = ease(clamp(t / 2.3)), push = ease(clamp((t - 1.7) / 1.1)), out = ease(clamp((t - 2.25) / (LENGTH - 2.25)));
    gl.uniform2f(fx.u('uRes'), W, H);
    gl.uniform1f(fx.u('uT'), t);
    gl.uniform1f(fx.u('uLon'), ((-40 + 119 * turn) * Math.PI) / 180);
    gl.uniform1f(fx.u('uLat'), ((5 + 17 * turn) * Math.PI) / 180);
    gl.uniform1f(fx.u('uR'), 0.31 + 0.04 * turn + 0.75 * push * push);
    gl.uniform1f(fx.u('uFade'), clamp(t / 0.35));
    fx.draw();
    el.style.opacity = String(1 - out);
    label.style.opacity = String(clamp((t - 0.6) / 0.6) * (1 - push));
    if (t >= LENGTH) finish(); else raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  setTimeout(finish, 8000);                                            // safety net
}
