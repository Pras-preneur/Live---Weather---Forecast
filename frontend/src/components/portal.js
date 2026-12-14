/**
 * Portal transition after sign-in: a ring of energy opens, swells until it swallows the screen (the route changes
 * behind it), then opens again from the centre onto the destination page.
 */
import { glQuad, NOISE } from './glfx.js';

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uT, uOuter, uHole, uPower;
${NOISE}
void main(){
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  float r = length(p), a = atan(p.y, p.x);
  float swirl = a + 2.2 / (r + 0.22) - uT * 2.4;
  vec2 q = vec2(cos(swirl), sin(swirl));
  float n = fbm(q * 2.3 + vec2(r * 5.0 - uT * 3.2, uT * 0.4));
  float wob = (fbm(q * 3.0 + uT * 1.7) - 0.5) * 0.07;
  float inside = smoothstep(uOuter + 0.012, uOuter - 0.012, r + wob);
  float open = smoothstep(uHole - 0.012, uHole + 0.012, r + wob);
  vec3 deep = mix(vec3(0.008, 0.012, 0.05), vec3(0.05, 0.22, 0.55), pow(n, 1.8) * 1.6);
  deep += vec3(0.45, 0.25, 0.9) * pow(fbm(q * 4.0 + r * 9.0 - uT * 5.0), 4.0) * 2.4;
  deep += stars(vec2(a * 28.0, 3.0 / (r + 0.08) + uT * 9.0), 0.86) * smoothstep(0.02, 0.3, r);
  deep += vec3(0.8, 0.92, 1.0) * exp(-r * 11.0) * 1.1;
  float body = inside * open;
  float rim = exp(-abs(r + wob - uOuter) * 30.0);
  if (uHole > 0.0) rim += exp(-abs(r + wob - uHole) * 30.0);
  float arcs = 0.45 + 1.3 * pow(fbm(q * 5.0 + vec2(uT * 4.0, r * 14.0)), 2.0);
  float sparks = stars(vec2(swirl * 16.0, r * 22.0 - uT * 14.0), 0.82) * exp(-abs(r - uOuter) * 9.0);
  vec3 glow = mix(vec3(0.15, 0.55, 1.0), vec3(1.0, 0.72, 0.28), smoothstep(0.35, 0.85, n)) * rim * arcs * 1.7;
  glow += vec3(1.0, 0.85, 0.55) * sparks * 1.6 + vec3(1.0) * pow(rim, 5.0) * 0.8;
  glow *= uPower;
  vec3 col = deep * body + glow;
  float alpha = clamp(body + max(glow.r, max(glow.g, glow.b)), 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(alpha)), alpha);
}`;

const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

/** Plays the portal. `onCovered` runs once while the screen is fully hidden. Resolves when the overlay is gone. */
export function playPortal({ reduced = false, tier = 'high', onCovered = () => {} } = {}) {
  let covered = false;
  const cover = () => { if (covered) return; covered = true; try { onCovered(); } catch { /* never strand the user */ } };
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;inset:0;z-index:1000';
  const cv = document.createElement('canvas'); cv.style.cssText = 'width:100%;height:100%;display:block';
  el.append(cv);
  const fx = reduced ? null : glQuad(cv, FRAG);
  if (!fx) { cover(); return Promise.resolve(); }
  document.body.append(el);
  const { gl } = fx;
  const dpr = Math.min(window.devicePixelRatio || 1, tier === 'low' ? 0.75 : 1.25);
  return new Promise((resolve) => {
    let t = 0, last = 0, raf = 0, over = false;
    const finish = () => { if (over) return; over = true; cancelAnimationFrame(raf); cover(); el.remove(); fx.destroy(); resolve(); };
    const frame = (now) => {
      t += last ? Math.min(1 / 30, (now - last) / 1000) : 0; last = now;
      const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
      if (cv.width !== W || cv.height !== H) fx.size(W, H);
      const far = Math.hypot(W, H) / Math.min(W, H) / 2 + 0.15;
      const born = ease(clamp(t / 0.8)), swallow = ease(clamp((t - 0.95) / 0.75)), reveal = ease(clamp((t - 2.0) / 0.9));
      gl.uniform2f(fx.u('uRes'), W, H);
      gl.uniform1f(fx.u('uT'), t);
      gl.uniform1f(fx.u('uOuter'), 0.3 * born + (far - 0.3) * swallow);
      gl.uniform1f(fx.u('uHole'), reveal * far);
      gl.uniform1f(fx.u('uPower'), clamp(t / 0.25) * (1 - clamp((t - 2.6) / 0.3)));
      fx.draw();
      if (t >= 1.75) cover();
      if (t >= 2.95) finish(); else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    setTimeout(finish, 7000);                                          // safety net
  });
}
