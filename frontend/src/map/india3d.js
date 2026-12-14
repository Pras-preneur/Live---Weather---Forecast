/**
 * Realistic 3D relief map of India (raw WebGL, no library). Real terrain shapes (Himalaya, ghats, plateaus, plains),
 * rivers, a glowing India border, animated sea with sun glint, and soft moving clouds with shadows. Drag to rotate and
 * tilt, scroll or pinch to zoom, double-click to reset. Click picks a place exactly like the flat map does.
 * Same controller shape as the 2D map. Returns null when WebGL is not available, so the caller can fall back.
 */
import { buildTerrain, heightAtWorld, toWorld, fromWorld, WORLD_HALF_X, Z_SCALE } from './terrain.js';
import { cameraPose, viewProj, project, rayFromPixel, pickSurface, clamp, frameDistance } from './camera.js';
import { nearestItem } from '../utils/geo.js';

const VERT = `
attribute vec3 aP; uniform mat4 uVP; uniform vec2 uHalf; varying vec2 vUv; varying vec3 vW;
void main() { vUv = vec2((aP.x + uHalf.x) / (2.0 * uHalf.x), (aP.y + 1.0) * 0.5); vW = aP; gl_Position = uVP * vec4(aP, 1.0); }`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uAlb, uNor, uAux; uniform vec3 uEye, uL; uniform float uTime, uClouds; uniform vec2 uSize;
varying vec2 vUv; varying vec3 vW;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
void main() {
  vec4 alb = texture2D(uAlb, vUv); vec3 N = normalize(texture2D(uNor, vUv).xyz * 2.0 - 1.0); vec4 ax = texture2D(uAux, vUv);
  vec3 V = normalize(uEye - vW), L = normalize(uL), Hh = normalize(L + V);
  // land: sun + sky light, glints on snow, a luminous India border
  float diff = max(dot(N, L), 0.0), sky = 0.5 + 0.5 * N.z;
  vec3 lc = alb.rgb * (0.26 + 0.3 * sky + 0.95 * diff);
  lc += pow(max(dot(N, Hh), 0.0), 40.0) * smoothstep(0.55, 0.9, ax.b) * 0.3;
  lc += vec3(0.1, 0.78, 0.95) * ax.a * (0.5 + 0.18 * sin(uTime * 1.3)) * (0.6 + 0.4 * sky);
  // sea: depth colour, ripples, fresnel sky, sun glint, foam at the shore
  vec2 p = vUv * uSize / 16.0;
  vec3 wn = normalize(vec3((vn(p + vec2(uTime * 0.3, 0.0)) - 0.5) * 0.5 + (vn(p * 2.3 - vec2(0.0, uTime * 0.45)) - 0.5) * 0.25,
                           (vn(p + vec2(5.0, uTime * 0.25)) - 0.5) * 0.5 + (vn(p * 2.1 + vec2(3.0, uTime * 0.35)) - 0.5) * 0.25, 1.0));
  vec3 sc = mix(vec3(0.012, 0.05, 0.115), vec3(0.04, 0.3, 0.4), ax.r);
  float fres = pow(1.0 - max(dot(wn, V), 0.0), 4.0), gl = pow(max(dot(reflect(-L, wn), V), 0.0), 90.0);
  sc = sc * (0.55 + 0.55 * max(dot(wn, L), 0.0)) + fres * vec3(0.1, 0.2, 0.36) + gl * vec3(1.0, 0.95, 0.85) * 0.85;
  sc += smoothstep(0.88, 1.0, ax.r) * (0.5 + 0.5 * sin(uTime * 1.6 + vUv.x * 500.0 + vUv.y * 300.0)) * 0.16;
  vec3 col = mix(sc, lc, alb.a);
  // moving clouds and their shadows
  if (uClouds > 0.5) {
    vec2 q = (vUv * vec2(4.0, 4.4) + vec2(uTime * 0.004, uTime * 0.0015)) * 0.8;
    float cm = smoothstep(0.54, 0.95, fbm(q)), cs = smoothstep(0.54, 0.95, fbm(q + vec2(-0.04, 0.045)));
    col *= 1.0 - 0.3 * cs * (1.0 - cm); col = mix(col, vec3(0.93, 0.96, 1.0), cm * 0.42);
  }
  float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)), a = smoothstep(0.0, 0.16, e); a *= a;
  gl_FragColor = vec4(col * a, a);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(`shader: ${log}`); }
  return s;
}

export function createIndiaMap(container, { locations = [], onPick, onFail } = {}) {
  const canvas = document.createElement('canvas'), over = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const BASE_LABEL = 'Interactive 3D relief map of India. Drag to rotate, scroll to zoom, click a place to select it. Use the search box for keyboard access.';
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', BASE_LABEL); canvas.className = 'imap__gl';
  over.className = 'imap__over'; over.setAttribute('aria-hidden', 'true');
  const wrap = document.createElement('div'); wrap.className = 'imap';
  const note = document.createElement('div'); note.className = 'imap__note'; note.textContent = 'Building terrain…'; note.setAttribute('role', 'status');
  const hint = document.createElement('div'); hint.className = 'imap__hint'; hint.setAttribute('aria-hidden', 'true'); hint.textContent = window.matchMedia?.('(pointer: coarse)').matches ? 'Drag to rotate · pinch to zoom · double-tap to reset' : 'Drag to rotate · scroll to zoom · double-click to reset';
  wrap.append(canvas, over, hint, note); container.append(wrap);
  const octx = over.getContext('2d');

  let items = locations.filter((l) => Number.isFinite(l.lat)), overlay = [], picked = null;
  let terrain = null, prog = null, tex = [], idxCount = 0, bufs = [], loc = {};
  let alive = true, raf = 0, last = 0, time = 0, dirty = true, idleAt = performance.now();
  const rmQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const DEF = { yaw: 0, pitch: 0.86, zoom: 0.98, tx: 0, ty: 0 };
  const view = { ...DEF }, goal = { ...DEF };
  const home = toWorld(82.2, 22.4); DEF.tx = home[0]; DEF.ty = home[1]; Object.assign(view, DEF); Object.assign(goal, DEF);
  let size = { w: 0, h: 0, dpr: 1 };

  function fail(err) { if (!alive) return; alive = false; console.warn('3D map unavailable:', err?.message || err); cleanup(); onFail?.(err); }

  function init() {
    const vs = compile(gl, gl.VERTEX_SHADER, VERT), fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(prog)}`);
    gl.useProgram(prog);
    for (const n of ['uVP', 'uHalf', 'uAlb', 'uNor', 'uAux', 'uEye', 'uL', 'uTime', 'uClouds', 'uSize']) loc[n] = gl.getUniformLocation(prog, n);
    loc.aP = gl.getAttribLocation(prog, 'aP');
    terrain = buildTerrain(768);
    // mesh: a grid of quads over the whole map, heights from the terrain
    const STRIDE = 3, cols = Math.floor((terrain.w - 1) / STRIDE), rows = Math.floor((terrain.h - 1) / STRIDE), verts = new Float32Array((cols + 1) * (rows + 1) * 3);
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const x = -WORLD_HALF_X + (c / cols) * 2 * WORLD_HALF_X, y = -1 + (r / rows) * 2, k = (r * (cols + 1) + c) * 3;
      verts[k] = x; verts[k + 1] = y; verts[k + 2] = heightAtWorld(terrain, x, y);
    }
    const idx = new Uint16Array(cols * rows * 6); let q = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1; idx[q++] = a; idx[q++] = b; idx[q++] = d; idx[q++] = b; idx[q++] = e; idx[q++] = d; }
    idxCount = idx.length;
    const vb = gl.createBuffer(), ib = gl.createBuffer(); bufs = [vb, ib];
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc.aP); gl.vertexAttribPointer(loc.aP, 3, gl.FLOAT, false, 12, 0);
    [terrain.alb, terrain.nor, terrain.aux].forEach((data, i) => {
      const t = gl.createTexture(); tex.push(t); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, terrain.w, terrain.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    });
    gl.uniform1i(loc.uAlb, 0); gl.uniform1i(loc.uNor, 1); gl.uniform1i(loc.uAux, 2);
    gl.uniform2f(loc.uHalf, WORLD_HALF_X, 1); gl.uniform2f(loc.uSize, terrain.w, terrain.h);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0);
    note.remove(); dirty = true;
  }

  function layout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = wrap.clientWidth || 640, h = wrap.clientHeight || 480;
    size = { w, h, dpr };
    canvas.width = over.width = Math.round(w * dpr); canvas.height = over.height = Math.round(h * dpr);
    dirty = true;
  }
  const lowFx = () => document.documentElement.dataset.fx === 'low' || document.documentElement.dataset.fx === 'static';
  const pose = () => cameraPose({ yaw: view.yaw, pitch: view.pitch, dist: frameDistance(size.w / Math.max(1, size.h)) / view.zoom, target: [view.tx, view.ty, 0.01] });

  function drawGL() {
    if (!terrain) return;
    const p = pose(), aspect = size.w / Math.max(1, size.h);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog);
    gl.uniformMatrix4fv(loc.uVP, false, viewProj(p, aspect));
    gl.uniform3f(loc.uEye, p.eye[0], p.eye[1], p.eye[2]); gl.uniform3f(loc.uL, -0.5, 0.45, 0.62);
    gl.uniform1f(loc.uTime, time); gl.uniform1f(loc.uClouds, lowFx() ? 0 : 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.vertexAttribPointer(loc.aP, 3, gl.FLOAT, false, 12, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs[1]);
    gl.drawElements(gl.TRIANGLES, idxCount, gl.UNSIGNED_SHORT, 0);
  }

  const surfaceZ = (lon, lat) => { const [x, y] = toWorld(lon, lat); return terrain ? heightAtWorld(terrain, x, y) : 0; };
  function drawOverlay() {
    const { w, h, dpr } = size; octx.setTransform(dpr, 0, 0, dpr, 0, 0); octx.clearRect(0, 0, w, h);
    if (!terrain) return;
    const p = pose(), aspect = w / h, at = (lon, lat, lift = 0) => { const [x, y] = toWorld(lon, lat); return project(p, aspect, w, h, [x, y, heightAtWorld(terrain, x, y) + lift]); };
    for (const it of items) {                                           // faint dots for places (districts only while a data layer is on)
      if (overlay.length ? it.type !== 'district' : it.type === 'district') continue;
      const s = at(it.lon, it.lat, 0.004); if (!s) continue;
      octx.beginPath(); octx.arc(s[0], s[1], it.type === 'district' ? 1.6 : 3.2, 0, 6.283); octx.fillStyle = it.type === 'district' ? 'rgba(127,208,255,.7)' : '#ffd54a'; octx.fill();
    }
    const order = overlay.map((o) => ({ o, base: at(o.lon, o.lat), top: at(o.lon, o.lat, 0.035) })).filter((m) => m.base && m.top).sort((a, b) => b.base[2] - a.base[2]);
    for (const { o, base, top } of order) {                             // marker on a short stem, so values float above the relief
      octx.strokeStyle = 'rgba(255,255,255,.45)'; octx.lineWidth = 1; octx.beginPath(); octx.moveTo(base[0], base[1]); octx.lineTo(top[0], top[1]); octx.stroke();
      octx.beginPath(); octx.arc(base[0], base[1], 2, 0, 6.283); octx.fillStyle = 'rgba(0,0,0,.55)'; octx.fill();
      octx.beginPath(); octx.arc(top[0], top[1], 11, 0, 6.283); octx.fillStyle = o.color; octx.fill(); octx.strokeStyle = 'rgba(255,255,255,.9)'; octx.lineWidth = 1.2; octx.stroke();
      octx.fillStyle = o.textColor || '#fff'; octx.font = '600 9px Inter, system-ui, sans-serif'; octx.textAlign = 'center'; octx.textBaseline = 'middle'; octx.fillText(o.text, top[0], top[1] + 0.5);
    }
    if (picked && Number.isFinite(picked.lat)) {
      const b = at(picked.lon, picked.lat), t = at(picked.lon, picked.lat, 0.09);
      if (b && t) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 3);
        octx.strokeStyle = 'rgba(255,255,255,.9)'; octx.lineWidth = 1.5; octx.beginPath(); octx.moveTo(b[0], b[1]); octx.lineTo(t[0], t[1]); octx.stroke();
        octx.beginPath(); octx.ellipse(b[0], b[1], 11 + 5 * pulse, 5 + 2.5 * pulse, 0, 0, 6.283); octx.strokeStyle = `rgba(255,255,255,${0.9 - 0.5 * pulse})`; octx.lineWidth = 2; octx.stroke();
        octx.beginPath(); octx.arc(t[0], t[1], 5, 0, 6.283); octx.fillStyle = '#fff'; octx.shadowColor = 'rgba(120,220,255,.9)'; octx.shadowBlur = 12; octx.fill(); octx.shadowBlur = 0;
      }
    }
  }

  function step(dt) {
    const k = 1 - Math.exp(-dt * 9);
    let moving = false;
    for (const key of ['yaw', 'pitch', 'zoom', 'tx', 'ty']) { const d = goal[key] - view[key]; if (Math.abs(d) > 1e-4) { view[key] += d * k; moving = true; } else view[key] = goal[key]; }
    return moving;
  }

  function frame(now) {
    raf = 0; if (!alive) return;
    const staticFx = document.documentElement.dataset.fx === 'static' || rmQuery?.matches;
    const ms = last ? now - last : 16.7; last = now; const dt = Math.min(ms, 50) / 1000;
    if (!terrain) { raf = requestAnimationFrame(frame); return; }
    time += dt;
    const moving = step(dt);
    if (!staticFx && !dragging && now - idleAt > 4000) { goal.yaw = DEF.yaw + Math.sin(time * 0.25) * 0.09; }   // a slow idle sway
    if (document.documentElement.dataset.fx === 'low') { raf = requestAnimationFrame(frame); if (!(frameN++ & 1) || moving) { drawGL(); drawOverlay(); } return; }
    if (staticFx && !moving && !dirty) { return; }               // reduced motion: draw only when something changes
    drawGL(); drawOverlay(); dirty = false;
    if (!staticFx || moving) raf = requestAnimationFrame(frame);
  }
  let frameN = 0;
  const kick = () => { dirty = true; if (!raf && alive && !document.hidden) raf = requestAnimationFrame(frame); };

  // ----- interaction
  let dragging = false, moved = 0, pts = new Map(), pinch0 = 0, zoom0 = 1;
  const rectOf = () => canvas.getBoundingClientRect();
  function surfaceAt(cx, cy) {
    const r = rectOf(), p = pose(), ray = rayFromPixel(p, size.w / size.h, r.width, r.height, cx - r.left, cy - r.top);
    return pickSurface(ray, (x, y) => heightAtWorld(terrain, x, y), { zMax: Z_SCALE * 1.05, extentX: WORLD_HALF_X });
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); idleAt = performance.now(); moved = 0;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom0 = goal.zoom; }
    dragging = true; canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); idleAt = performance.now();
    if (pts.size === 2) { const [a, b] = [...pts.values()]; goal.zoom = clamp(zoom0 * (Math.hypot(a[0] - b[0], a[1] - b[1]) / (pinch0 || 1)), 0.8, 4); moved += 10; kick(); return; }
    const dx = e.clientX - prev[0], dy = e.clientY - prev[1]; moved += Math.abs(dx) + Math.abs(dy);
    if (e.shiftKey || e.buttons === 2) {                                   // pan
      const s = 0.0022 / goal.zoom; goal.tx = clamp(goal.tx - dx * s * Math.cos(goal.yaw) - dy * s * Math.sin(goal.yaw) * 1.2, -WORLD_HALF_X, WORLD_HALF_X); goal.ty = clamp(goal.ty + dy * s * Math.cos(goal.yaw) * 1.4 - dx * s * Math.sin(goal.yaw), -1, 1);
    } else { goal.yaw = clamp(goal.yaw - dx * 0.006, -0.9, 0.9); goal.pitch = clamp(goal.pitch + dy * 0.005, 0.2, 1.3); }
    kick();
  });
  const up = (e) => { pts.delete(e.pointerId); if (!pts.size) { dragging = false; canvas.style.cursor = ''; } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    if (!terrain) return; e.preventDefault(); idleAt = performance.now();
    const f = Math.exp(-e.deltaY * 0.0016), nz = clamp(goal.zoom * f, 0.8, 4);
    if (f > 1) { const hit = surfaceAt(e.clientX, e.clientY); if (hit) { goal.tx += (hit[0] - goal.tx) * 0.22; goal.ty += (hit[1] - goal.ty) * 0.22; } }   // zoom toward the cursor
    goal.zoom = nz; kick();
  }, { passive: false });
  canvas.addEventListener('dblclick', () => { Object.assign(goal, DEF); kick(); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('click', (e) => {
    if (moved > 6 || !terrain) return;
    let hit = surfaceAt(e.clientX, e.clientY); if (!hit) return;
    const [lon, lat] = fromWorld(hit[0], hit[1]);
    const { item, distanceKm } = nearestItem(items, lat, lon);
    onPick?.({ lat, lon, item: item && distanceKm <= 220 ? item : null, distanceKm });
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail(new Error('WebGL context lost')); });

  const ro = new ResizeObserver(() => { layout(); kick(); }); ro.observe(wrap);
  const onVis = () => { if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; } else kick(); };
  document.addEventListener('visibilitychange', onVis);
  layout();

  function cleanup() {
    if (raf) cancelAnimationFrame(raf); raf = 0; ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
    try { tex.forEach((t) => gl.deleteTexture(t)); bufs.forEach((b) => gl.deleteBuffer(b)); if (prog) gl.deleteProgram(prog); gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* already gone */ }
    wrap.remove();
  }

  // build the terrain after the first paint so the page does not freeze
  setTimeout(() => { if (!alive) return; try { init(); kick(); } catch (e) { fail(e); } }, 40);

  return {
    kind: '3d', canvas,
    setPicked(p) {
      picked = p; kick();
      if (p && Number.isFinite(p.lat) && terrain) { const [x, y] = toWorld(p.lon, p.lat); goal.tx = clamp(x, -WORLD_HALF_X * 0.9, WORLD_HALF_X * 0.9); goal.ty = clamp(y, -0.95, 0.95); goal.zoom = Math.max(goal.zoom, 1.6); idleAt = performance.now(); }
    },
    setOverlay(list) { overlay = list; canvas.setAttribute('aria-label', list.length ? `3D relief map of India with current weather values for ${list.length} states and union territories. ${list.map((o) => o.label).join('; ')}` : BASE_LABEL); kick(); },
    setLocations(list) { items = list.filter((l) => Number.isFinite(l.lat)); kick(); },
    focus() {}, setAutoRotate() {}, redraw: kick,
    resetView() { Object.assign(goal, DEF); kick(); },
    destroy() { alive = false; cleanup(); },
    // exposed for tests
    _view: () => ({ ...view }), _surfaceZ: surfaceZ,
  };
}
