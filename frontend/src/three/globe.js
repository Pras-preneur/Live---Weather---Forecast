import { latLonToVec3, vec3ToLatLon, faceRotation, INDIA_CENTER, nearestItem, clamp, shortestAngleDelta, mulberry32 } from '../utils/geo.js';
import { paintDay, paintNight } from './earthTexture.js';

/**
 * Interactive Three.js globe. Lazy-loaded; throws if WebGL/three are unavailable so the
 * caller can fall back to the 2D map.
 *
 * createGlobe(container, { locations, onPick, reducedMotion }) -> controller
 */
export async function createGlobe(container, { locations = [], onPick, reducedMotion = false, onFail } = {}) {
  const THREE = await import('three');
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Interactive 3D globe centred on India. Drag to rotate, scroll or pinch to zoom, click a place to select it. Use the search box or the state menu for keyboard access.');
  canvas.tabIndex = 0;
  container.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  const ZMIN = 1.9, ZMAX = 6.5;
  let zoom = 3.6;
  camera.position.set(0, 0, zoom);

  // --- textures (procedural unless a real one is provided in /textures)
  const mkTex = (paint, w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  };
  const dayTex = mkTex(paintDay, 2048, 1024);
  const nightTex = mkTex(paintNight, 2048, 1024);
  const loader = new THREE.TextureLoader();
  for (const [file, slot] of [['earth-day.jpg', dayTex], ['earth-night.jpg', nightTex]]) {
    loader.load(`/textures/${file}`, (t) => { t.colorSpace = THREE.SRGBColorSpace; const u = slot === dayTex ? earthMat.uniforms.uDay : earthMat.uniforms.uNight; u.value = t; }, undefined, () => {});
  }

  const earthMat = new THREE.ShaderMaterial({
    uniforms: { uDay: { value: dayTex }, uNight: { value: nightTex }, uSun: { value: new THREE.Vector3(-0.55, 0.45, 0.9).normalize() } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uDay; uniform sampler2D uNight; uniform vec3 uSun; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        vec3 n=normalize(vN); vec3 v=normalize(vV);
        float d=dot(n,normalize(uSun));
        float k=smoothstep(-0.18,0.28,d);
        vec3 day=texture2D(uDay,vUv).rgb*(0.42+0.85*max(d,0.0));
        vec3 night=texture2D(uNight,vUv).rgb*1.5+texture2D(uDay,vUv).rgb*0.08;
        vec3 col=mix(night,day,k);
        float rim=pow(1.0-max(dot(n,v),0.0),3.0);
        col+=rim*vec3(0.18,0.5,1.0)*0.9;
        gl_FragColor=vec4(col,1.0);
      }`,
  });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), earthMat);
  scene.add(earth);

  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.14, 64, 48), new THREE.ShaderMaterial({
    transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `varying vec3 vN; void main(){ vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying vec3 vN; void main(){ float i=pow(0.72-dot(vN,vec3(0.0,0.0,1.0)),2.6); gl_FragColor=vec4(0.25,0.6,1.0,1.0)*i; }`,
  }));
  scene.add(atmo);

  // orbit lines + stars
  const orbitMat = new THREE.LineBasicMaterial({ color: 0x4aa3ff, transparent: true, opacity: 0.28 });
  const orbits = new THREE.Group();
  for (const [rx, rz, tilt] of [[1.55, 1.45, 0.5], [1.85, 1.7, -0.35]]) {
    const pts = []; for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * rx, 0, Math.sin(a) * rz)); }
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), orbitMat); l.rotation.x = tilt; l.rotation.z = tilt * 0.4; orbits.add(l);
  }
  scene.add(orbits);
  const rnd = mulberry32(9); const sp = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.283, r = 12 + rnd() * 6, s = Math.sqrt(1 - u * u); sp[i * 3] = r * s * Math.cos(a); sp[i * 3 + 1] = r * u; sp[i * 3 + 2] = r * s * Math.sin(a) - 6; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xbcd4ff, size: 0.05, sizeAttenuation: true, transparent: true, opacity: 0.8, depthWrite: false }));
  scene.add(stars);

  // --- markers
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.45, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  let items = [];
  let markers = null;
  function setLocations(list) {
    items = list.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lon));
    if (markers) { earth.remove(markers); markers.geometry.dispose(); markers.material.dispose(); }
    const pos = new Float32Array(items.length * 3), col = new Float32Array(items.length * 3);
    items.forEach((it, i) => {
      const [x, y, z] = latLonToVec3(it.lat, it.lon, 1.004); pos.set([x, y, z], i * 3);
      const c = new THREE.Color(it.type === 'district' ? 0x7fd0ff : 0xffd54a); col.set([c.r, c.g, c.b], i * 3);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    markers = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.028, map: dot, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, alphaTest: 0.05 }));
    earth.add(markers);
  }
  setLocations(locations);

  const pin = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.03, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false }));
  pin.visible = false; pin.renderOrder = 10; earth.add(pin);
  let pinPulse = 0;
  function setPicked(p) {
    if (!p || !Number.isFinite(p.lat)) { pin.visible = false; return; }
    const [x, y, z] = latLonToVec3(p.lat, p.lon, 1.01);
    pin.position.set(x, y, z); pin.lookAt(x * 2, y * 2, z * 2); pin.visible = true;
  }

  // --- rotation state
  const f0 = faceRotation(INDIA_CENTER.lat, INDIA_CENTER.lon);
  let yaw = f0.yaw, pitch = f0.pitch;
  let tYaw = yaw, tPitch = pitch, tZoom = zoom;
  let lastInput = performance.now();
  let autoRotate = !reducedMotion;
  earth.rotation.set(pitch, yaw, 0, 'XYZ');

  function focus(lat, lon, { zoom: z = 2.6, instant = false } = {}) {
    const r = faceRotation(lat, lon);
    tYaw = yaw + shortestAngleDelta(yaw, r.yaw); tPitch = clamp(r.pitch, -1.2, 1.2); tZoom = clamp(z, ZMIN, ZMAX);
    lastInput = performance.now();
    if (instant || reducedMotion) { yaw = tYaw; pitch = tPitch; zoom = tZoom; }
  }

  // --- input
  const ptrs = new Map(); let down = null; let pinch0 = 0;
  const raycaster = new THREE.Raycaster(); const sphere = new THREE.Sphere(new THREE.Vector3(), 1); const hit = new THREE.Vector3();
  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectSphere(sphere, hit)) return null;
    earth.updateMatrixWorld();
    const local = earth.worldToLocal(hit.clone());
    const { lat, lon } = vec3ToLatLon([local.x, local.y, local.z]);
    const { item, distanceKm } = nearestItem(items, lat, lon);
    const radius = zoom < 3 ? 140 : 300;
    return { lat, lon, item: item && distanceKm <= radius ? item : null, distanceKm };
  }
  const onDown = (e) => { canvas.setPointerCapture?.(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } lastInput = performance.now(); };
  const onMove = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; lastInput = performance.now();
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) tZoom = clamp(tZoom * (pinch0 / d), ZMIN, ZMAX); pinch0 = d; if (down) down.moved += 99; return; }
    if (down) down.moved += Math.abs(dx) + Math.abs(dy);
    const k = 0.0055 * (zoom / 3.6);
    tYaw += dx * k; tPitch = clamp(tPitch + dy * k, -1.25, 1.25); yaw = tYaw; pitch = tPitch;
  };
  const onUp = (e) => {
    ptrs.delete(e.pointerId); pinch0 = 0;
    if (down && down.moved < 6 && performance.now() - down.t < 500 && ptrs.size === 0) {
      const hitInfo = pickAt(e.clientX, e.clientY); if (hitInfo) onPick?.(hitInfo);
    }
    if (!ptrs.size) down = null; lastInput = performance.now();
  };
  const onWheel = (e) => { e.preventDefault(); tZoom = clamp(tZoom * (1 + Math.sign(e.deltaY) * 0.08), ZMIN, ZMAX); lastInput = performance.now(); };
  const onKey = (e) => {
    const step = 0.12; let used = true;
    if (e.key === 'ArrowLeft') tYaw += step; else if (e.key === 'ArrowRight') tYaw -= step;
    else if (e.key === 'ArrowUp') tPitch = clamp(tPitch + step, -1.25, 1.25); else if (e.key === 'ArrowDown') tPitch = clamp(tPitch - step, -1.25, 1.25);
    else if (e.key === '+' || e.key === '=') tZoom = clamp(tZoom * 0.9, ZMIN, ZMAX); else if (e.key === '-') tZoom = clamp(tZoom * 1.1, ZMIN, ZMAX);
    else used = false;
    if (used) { e.preventDefault(); lastInput = performance.now(); }
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false }); canvas.addEventListener('keydown', onKey);
  const onLost = (e) => { e.preventDefault(); onFail?.(new Error('WebGL context lost')); };
  canvas.addEventListener('webglcontextlost', onLost);

  // --- sizing + loop
  function resize() {
    const w = container.clientWidth || 600, h = container.clientHeight || 400;
    renderer.setSize(w, h, false); canvas.style.width = '100%'; canvas.style.height = '100%';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  let raf = 0, visible = true, last = performance.now();
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { threshold: 0 }); io.observe(container);
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!visible || document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (autoRotate && !ptrs.size && now - lastInput > 4000) { tYaw -= dt * 0.05; yaw = tYaw; }
    const ease = reducedMotion ? 1 : 1 - Math.pow(0.001, dt);
    yaw += (tYaw - yaw) * ease; pitch += (tPitch - pitch) * ease; zoom += (tZoom - zoom) * ease;
    earth.rotation.set(pitch, yaw, 0, 'XYZ'); camera.position.z = zoom;
    orbits.rotation.y += reducedMotion ? 0 : dt * 0.06;
    if (pin.visible && !reducedMotion) { pinPulse += dt * 3; pin.scale.setScalar(1 + Math.sin(pinPulse) * 0.25); }
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    kind: '3d', canvas, focus, setPicked, setLocations,
    setAutoRotate: (v) => { autoRotate = v && !reducedMotion; },
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      canvas.removeEventListener('wheel', onWheel); canvas.removeEventListener('webglcontextlost', onLost);
      scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) { (Array.isArray(m) ? m : [m]).forEach((x) => { x.map?.dispose?.(); x.dispose(); }); } });
      dayTex.dispose(); nightTex.dispose(); dot.dispose(); renderer.dispose(); renderer.forceContextLoss?.(); canvas.remove();
    },
  };
}
