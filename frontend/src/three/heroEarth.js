import { paintDay, paintNight, paintMask } from './earthTexture.js';
import { earthVertex, earthFragment, cloudFragment, atmoVertex, atmoFragment } from './earthShader.js';
import { INDIA_RINGS } from '../data/landData.js';
import { earthParams, ringProgress, BORDER_VERT, BORDER_FRAG, GOLD } from './borderPulse.js';
import { faceRotation, INDIA_CENTER, latLonToVec3, mulberry32, nearestItem, clamp, shortestAngleDelta } from '../utils/geo.js';
import { screenToLatLon, dragToRotation } from '../utils/pick.js';
import { lerp } from '../animations/scrollScene.js';

/**
 * The hero Earth. Two interchangeable implementations with the same controller:
 *   createHeroEarth(host, opts)   live Three.js (texture, clouds, night lights, atmosphere glow,
 *                                 India outline, weather pins) - needs WebGL
 *   createCssEarth(host, opts)    CSS sphere with the same painted texture - used when WebGL is
 *                                 missing, in static mode, or if the GL context is lost
 * controller: { resize(W,H), update(state, dt), destroy(), kind }
 * state: { x, y, r (px), spin 0..1, glow 0..1, outline 0..1, pins 0..1 }
 * Pins are reported back through opts.onPins([{id,x,y,show}]) so HTML labels can follow them.
 * Once state.interactive is ~1 the same Earth is the app's globe: drag to turn it, click to pick a place
 * (opts.inputEl receives the pointer events), plus setLocations / setPicked / focus like the old stage globe.
 */
export const PINS = [
  { id: 'delhi', name: 'Delhi', lat: 28.61, lon: 77.21 }, { id: 'mumbai', name: 'Mumbai', lat: 19.08, lon: 72.88 },
  { id: 'chennai', name: 'Chennai', lat: 13.08, lon: 80.27 }, { id: 'kolkata', name: 'Kolkata', lat: 22.57, lon: 88.36 },
  { id: 'bengaluru', name: 'Bengaluru', lat: 12.97, lon: 77.59 },
];

const F0 = faceRotation(INDIA_CENTER.lat, INDIA_CENTER.lon);
/** Yaw/pitch for a spin value: far side at 0, facing India at 1 (plus idle drift while still travelling). */
export function orientation(spin, t = 0) {
  const e = 1 - (1 - spin) ** 2;
  return { yaw: lerp(F0.yaw + 2.7, F0.yaw, e) + (1 - spin) * t * 0.34, pitch: lerp(0.08, F0.pitch, e) };
}

/** Zoom limits and steps for the interactive Earth (1 = the framed globe). */
export const ZOOM_MIN = 1, ZOOM_MAX = 4.5;
export const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
/** Wheel delta -> zoom factor (trackpads send small deltas, mice big ones). */
export const wheelFactor = (dy) => Math.exp(-Math.max(-120, Math.min(120, dy)) * 0.0022);

let shaderBroken = false;   // once a driver rejects the shader, later attempts go straight to the CSS Earth instead of looping
export async function createHeroEarth(host, { low = false, tier = null, onPins = () => {}, onFail, onPick = () => {}, onZoom = () => {}, inputEl = null } = {}) {
  if (shaderBroken) throw new Error('Earth shader unsupported on this device');
  const THREE = await import('three');
  const canvas = document.createElement('canvas'); canvas.className = 'hero3d__gl'; canvas.setAttribute('aria-hidden', 'true');
  const ep = earthParams(tier || { texture: low ? 1024 : 4096, particles: low ? 0.15 : 0.7, dprCap: low ? 1.25 : 2 });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? Math.min(1.25, ep.dprCap) : ep.dprCap)); renderer.setClearColor(0, 0);
  renderer.debug.onShaderError = () => { shaderBroken = true; lost = true; onFail?.(); };   // a driver that rejects the shader falls back to the CSS Earth
  host.append(canvas);
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -4000, 4000);
  cam.position.z = 1000;

  const tex = (paint, w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; paint(c); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; };   // raw values: the shader works in display space, so no sRGB decode
  const maskTex = tex((c) => paintMask(c, low ? 1.5 : 2.5), ep.maskW, ep.maskH);
  const night = tex(paintNight, ep.nightW, ep.nightH);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  // Optional photographic maps: drop earth-day.jpg / earth-night.jpg into public/textures and they replace the procedural colour.
  const photoU = { value: blank }, photoOn = { value: 0 };
  const loader = new THREE.TextureLoader();
  loader.load('/textures/earth-day.jpg', (t) => { t.anisotropy = 8; photoU.value = t; photoOn.value = 1; }, undefined, () => {});
  loader.load('/textures/earth-night.jpg', (t) => { night.image = t.image; night.needsUpdate = true; }, undefined, () => {});

  const group = new THREE.Group(); scene.add(group);          // positioned/scaled in px
  const body = new THREE.Group(); group.add(body);            // rotates (yaw/pitch)
  // Lighting is done in view space against a fixed sun; uSunO is the same sun in object space (for cloud shadows and relief).
  const sunV = new THREE.Vector3(-0.5, 0.45, 0.8).normalize(), sunO = new THREE.Vector3(), eul = new THREE.Euler();
  const shared = { uSunV: { value: sunV }, uSunO: { value: sunO }, uTime: { value: 0 }, uCloudRot: { value: 0 }, uCloudAmt: { value: low ? 0.75 : 0.9 }, uR: { value: 300 } };
  const defines = { OCT: low ? 4 : 6 };
  const mat = new THREE.ShaderMaterial({
    defines, uniforms: { ...shared, uMask: { value: maskTex }, uNight: { value: night }, uPhoto: photoU, uPhotoOn: photoOn, uGlow: { value: 1 } },
    vertexShader: earthVertex, fragmentShader: earthFragment,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, low ? 64 : 128, low ? 40 : 80), mat);
  body.add(earth);

  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.012, low ? 48 : 96, low ? 32 : 64),
    new THREE.ShaderMaterial({ defines, uniforms: { ...shared }, vertexShader: earthVertex, fragmentShader: cloudFragment, transparent: true, depthWrite: false }));
  body.add(clouds);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.14, 64, 48), new THREE.ShaderMaterial({
    transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { uK: { value: 1 }, uSunV: shared.uSunV },
    vertexShader: atmoVertex, fragmentShader: atmoFragment,
  }));
  group.add(atmo);

  // India outline (glows in on scroll) + pins
  // gold borders: a dim gold line with 1-3 bright pulses travelling along each ring (shader, see three/borderPulse.js)
  const lineMat = new THREE.ShaderMaterial({ vertexShader: BORDER_VERT, fragmentShader: BORDER_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uSpeed: { value: 0.11 }, uWidth: { value: 0.035 }, uCount: { value: ep.pulses }, uBase: { value: new THREE.Vector3(...GOLD.base) }, uHot: { value: new THREE.Vector3(...GOLD.hot) } } });
  const outline = new THREE.Group();
  for (const ring of INDIA_RINGS) {
    const pts = ring.map(([lon, lat]) => new THREE.Vector3(...latLonToVec3(lat, lon, 1.006)));
    pts.push(pts[0].clone());
    const { s } = ringProgress(ring);
    const g = new THREE.BufferGeometry().setFromPoints(pts); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(s), 1));
    outline.add(new THREE.Line(g, lineMat));
  }
  body.add(outline);
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.3, 'rgba(255,235,170,.95)'); g.addColorStop(1, 'rgba(255,200,80,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const pinPos = PINS.map((p) => new THREE.Vector3(...latLonToVec3(p.lat, p.lon, 1.01)));
  const pg = new THREE.BufferGeometry().setFromPoints(pinPos);
  const pinMat = new THREE.PointsMaterial({ size: 16, map: dotTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: false });
  const pinPoints = new THREE.Points(pg, pinMat); body.add(pinPoints);

  // markers for every place + a ring on the picked one (sizes are in pixels: orthographic camera)
  const mkDot = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(0.5, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c; })());
  let items = [], markers = null;
  function setLocations(list = []) {
    items = list.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lon));
    if (markers) { body.remove(markers); markers.geometry.dispose(); markers.material.dispose(); markers = null; }
    if (!items.length) return;
    const pos = new Float32Array(items.length * 3), col = new Float32Array(items.length * 3);
    items.forEach((it, i) => { pos.set(latLonToVec3(it.lat, it.lon, 1.004), i * 3); const c = new THREE.Color(it.type === 'district' ? 0x7fd0ff : 0xffd54a); col.set([c.r, c.g, c.b], i * 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    markers = new THREE.Points(g, new THREE.PointsMaterial({ size: low ? 6 : 8, map: mkDot, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: false, alphaTest: 0.05, opacity: 0 }));
    body.add(markers);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.025, 0.04, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false }));
  ring.visible = false; ring.renderOrder = 10; body.add(ring);
  function setPicked(p) {
    if (!p || !Number.isFinite(p.lat)) { ring.visible = false; return; }
    const [x, y, z] = latLonToVec3(p.lat, p.lon, 1.01); ring.position.set(x, y, z); ring.lookAt(x * 2, y * 2, z * 2); ring.visible = true;
  }

  // user rotation sits on top of the scripted orientation: offsets are blended in by state.interactive
  let offYaw = 0, offPitch = 0, velYaw = 0, velPitch = 0, tgt = null, drag = null, cur = { x: 0, y: 0, r: 1, yaw: 0, pitch: 0, ik: 0 };
  // zoom: wheel / pinch / double-click / buttons / keys. zoomT is the target, zoom eases towards it.
  let zoom = 1, zoomT = 1; const touches = new Map(); let pinch0 = null;
  const setZoom = (z) => { zoomT = clampZoom(z); onZoom(zoomT); };
  const zoomBy = (f) => setZoom(zoomT * f);
  function onWheel(e) {
    if (cur.ik < 0.6 || !inside(e)) return;
    const f = wheelFactor(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY);
    // at the lowest zoom a downward wheel is the user scrolling the page on: let it through
    if (zoomT <= ZOOM_MIN + 0.001 && f <= 1) return;
    e.preventDefault(); zoomBy(f);
  }
  const onDbl = (e) => { if (cur.ik < 0.6 || !inside(e)) return; setZoom(zoomT > 1.6 ? 1 : zoomT * 2.2); };
  function focus(lat, lon) {
    const r = faceRotation(lat, lon);
    tgt = { y: offYaw + shortestAngleDelta(F0.yaw + offYaw, r.yaw), p: clamp(r.pitch, -1.2, 1.2) - F0.pitch }; velYaw = velPitch = 0;
  }
  function pickAt(clientX, clientY) {
    const box = (inputEl || canvas).getBoundingClientRect();
    const hit = screenToLatLon(clientX - box.left - cur.x, clientY - box.top - cur.y, cur.r, cur.yaw, cur.pitch);
    if (!hit) return null;
    const { item, distanceKm } = nearestItem(items, hit.lat, hit.lon);
    return { lat: hit.lat, lon: hit.lon, item: item && distanceKm <= 220 ? item : null };
  }
  const inside = (e) => { const b = (inputEl || canvas).getBoundingClientRect(); return Math.hypot(e.clientX - b.left - cur.x, e.clientY - b.top - cur.y) <= cur.r * 1.03; };
  const onDown = (e) => {
    if (e.pointerType === 'touch' && cur.ik >= 0.6) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: zoomT }; drag = null; inputEl.classList.remove('is-drag'); return; }
    }
    if (cur.ik < 0.6 || e.button > 0 || !inside(e)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0 }; tgt = null; velYaw = velPitch = 0;
    inputEl.setPointerCapture?.(e.pointerId); inputEl.classList.add('is-drag');
  };
  const onMove = (e) => {
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch0 && touches.size === 2) { const [a, b] = [...touches.values()]; setZoom(pinch0.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch0.d)); return; }
    }
    if (!drag || e.pointerId !== drag.id) { if (inputEl && cur.ik > 0.6) inputEl.classList.toggle('is-over', inside(e)); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    const { dYaw, dPitch } = dragToRotation(dx, dy, cur.r); offYaw += dYaw; offPitch += dPitch; velYaw = dYaw * 40; velPitch = dPitch * 40;
  };
  const onUp = (e) => {
    if (touches.delete(e.pointerId) && touches.size < 2) pinch0 = null;
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null; inputEl.classList.remove('is-drag');
    if (e.type === 'pointerup' && d.moved < 6 && performance.now() - d.t < 500) { const p = pickAt(e.clientX, e.clientY); if (p) { velYaw = velPitch = 0; onPick(p); } }
  };
  if (inputEl) { inputEl.addEventListener('pointerdown', onDown); inputEl.addEventListener('pointermove', onMove); inputEl.addEventListener('pointerup', onUp); inputEl.addEventListener('pointercancel', onUp); inputEl.addEventListener('wheel', onWheel, { passive: false }); inputEl.addEventListener('dblclick', onDbl); }

  let W = 1, H = 1, time = 0, lost = false;
  const world = new THREE.Vector3();
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; onFail?.(); });

  return {
    kind: 'webgl', canvas, setLocations, setPicked, focus, zoomBy, setZoom, getZoom: () => zoomT,
    resize(w, hh) { W = Math.max(1, w); H = Math.max(1, hh); renderer.setSize(W, H, false); canvas.style.width = `${W}px`; canvas.style.height = `${H}px`; cam.left = -W / 2; cam.right = W / 2; cam.top = H / 2; cam.bottom = -H / 2; cam.updateProjectionMatrix(); },
    update(s, dt = 0.016) {
      if (lost) return;
      time += dt; const ik = s.interactive || 0;
      if (!drag) {
        if (tgt) { const k = 1 - Math.exp(-dt / 0.18); offYaw += (tgt.y - offYaw) * k; offPitch += (tgt.p - offPitch) * k; if (Math.abs(tgt.y - offYaw) + Math.abs(tgt.p - offPitch) < 0.002) tgt = null; }
        else if (velYaw || velPitch) { offYaw += velYaw * dt; offPitch += velPitch * dt; const d = Math.exp(-dt / 0.4); velYaw *= d; velPitch *= d; if (Math.abs(velYaw) + Math.abs(velPitch) < 0.002) velYaw = velPitch = 0; }
      }
      offPitch = clamp(offPitch, -1.2 - F0.pitch, 1.2 - F0.pitch);
      zoom += (zoomT - zoom) * (1 - Math.exp(-dt / 0.12));
      if (Math.abs(zoomT - zoom) < 0.0005) zoom = zoomT;
      const r = Math.max(2, s.r * (1 + (zoom - 1) * ik)); group.position.set(s.x - W / 2, H / 2 - s.y, 0); group.scale.setScalar(r);
      const o = orientation(s.spin, time); const yaw = o.yaw + offYaw * ik, pitch = o.pitch + offPitch * ik;
      cur = { x: s.x, y: s.y, r, yaw, pitch, ik };
      body.rotation.set(pitch, yaw, 0, 'XYZ');
      // shading stays sun-fixed: rotate the light the other way
      sunO.copy(sunV).applyEuler(eul.set(-pitch, -yaw, 0, 'ZYX'));
      mat.uniforms.uGlow.value = s.glow; atmo.material.uniforms.uK.value = 0.7 + 0.7 * s.glow;
      shared.uTime.value = time; shared.uR.value = r * (renderer.getPixelRatio?.() || 1); shared.uCloudRot.value = time * 0.012; clouds.rotation.y = 0; lineMat.uniforms.uOpacity.value = s.outline; lineMat.uniforms.uTime.value = time; pinMat.opacity = s.pins; if (markers) markers.material.opacity = ik;
      if (inputEl) inputEl.style.pointerEvents = ik > 0.6 ? 'auto' : 'none';
      group.updateMatrixWorld(true);
      onPins(PINS.map((p, i) => { world.copy(pinPos[i]).applyMatrix4(body.matrixWorld); return { id: p.id, x: world.x + W / 2, y: H / 2 - world.y, show: s.pins > 0.15 && world.z > r * 0.15 }; }));
      renderer.render(scene, cam);
    },
    destroy() {
      if (inputEl) { inputEl.removeEventListener('pointerdown', onDown); inputEl.removeEventListener('pointermove', onMove); inputEl.removeEventListener('pointerup', onUp); inputEl.removeEventListener('pointercancel', onUp); inputEl.removeEventListener('wheel', onWheel); inputEl.removeEventListener('dblclick', onDbl); }
      markers?.geometry.dispose(); markers?.material.dispose(); mkDot.dispose(); renderer.dispose(); maskTex.dispose(); night.dispose(); blank.dispose(); photoU.value?.dispose?.(); dotTex.dispose(); canvas.remove();
    },
  };
}

/** No-WebGL / static fallback: same controller, painted CSS sphere. */
export function createCssEarth(host, { onPins = () => {} } = {}) {
  const el = document.createElement('div'); el.className = 'hero3d__css-earth'; el.setAttribute('aria-hidden', 'true');
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; paintDay(c);
  el.style.setProperty('--tex', `url(${c.toDataURL('image/jpeg', 0.82)})`);
  host.append(el);
  return {
    kind: 'css', canvas: el, resize() {}, setLocations() {}, setPicked() {}, focus() {},
    update(s) {
      const d = s.r * 2;
      el.style.width = el.style.height = `${d}px`; el.style.transform = `translate3d(${s.x - s.r}px, ${s.y - s.r}px, 0)`;
      // visible window = 180 deg of a 200%-wide texture: left edge at (centre lon + 90) / 180 of the box. Starts over the Americas, ends centred on India.
      const e = 1 - (1 - s.spin) ** 2; const centre = lerp(INDIA_CENTER.lon - 160, INDIA_CENTER.lon, e);
      el.style.setProperty('--lon', `${((centre + 90) / 180) * 100}%`); el.style.setProperty('--glow', String(s.glow));
      onPins([]);
    },
    destroy() { el.remove(); },
  };
}
