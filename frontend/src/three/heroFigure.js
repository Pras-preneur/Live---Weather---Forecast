import { figureVertex, figureFragment } from './figureShader.js';
import { buildDepth, planes } from '../utils/depth.js';

/** Head and body turn gently towards the pointer and drift on their own, so he reads as floating, not pasted. */
export function lookRotation(lookX, lookY, t) {
  return {
    y: lookX * 0.14 + Math.sin(t * 0.55) * 0.075,
    x: -lookY * 0.07 + Math.sin(t * 0.7 + 1.0) * 0.032,
    z: Math.sin(t * 0.45) * 0.014,
  };
}

/**
 * Lit, tilting relief of the hero artwork. Resolves to { canvas, resize, update, destroy }.
 * The caller positions the canvas over the figure box; `pad` is the extra margin (fraction of the box on every side)
 * that room is left for when he tilts and sways, so nothing clips.
 */
export async function createHeroFigure(host, { url, low = false, pad = 0.05, onFail } = {}) {
  const THREE = await import('three');
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });

  // depth map from the artwork's own silhouette and brightness, computed once at a quarter of the resolution
  const dw = Math.min(360, img.naturalWidth), dh = Math.round(dw * img.naturalHeight / img.naturalWidth);
  const cv = document.createElement('canvas'); cv.width = dw; cv.height = dh;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, dw, dh);
  const { alpha, luma } = planes(cx.getImageData(0, 0, dw, dh).data, dw, dh);
  const depth = buildDepth(alpha, dw, dh, luma, { radius: Math.round(dw * 0.07), detail: 0.42, blur: 2 });
  const flipped = new Uint8Array(depth.length); for (let y = 0; y < dh; y++) flipped.set(depth.subarray((dh - 1 - y) * dw, (dh - y) * dw), y * dw);   // row 0 = bottom, like uv.y = 0
  const depthTex = new THREE.DataTexture(flipped, dw, dh, THREE.RedFormat, THREE.UnsignedByteType);
  depthTex.minFilter = depthTex.magFilter = THREE.LinearFilter; depthTex.generateMipmaps = false; depthTex.needsUpdate = true;

  const tex = new THREE.Texture(img); tex.anisotropy = 8; tex.needsUpdate = true;     // raw values; the shader works in display space

  const canvas = document.createElement('canvas'); canvas.className = 'hero3d__figgl'; canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.25 : 2)); renderer.setClearColor(0, 0);
  let broken = false; renderer.debug.onShaderError = () => { broken = true; onFail?.(); };
  host.append(canvas);

  const scene = new THREE.Scene(), FOV = 16;
  const cam = new THREE.PerspectiveCamera(FOV, 1, 10, 20000);
  const uniforms = {
    uTex: { value: tex }, uDepth: { value: depthTex }, uTexel: { value: new THREE.Vector2(1 / dw, 1 / dh) }, uLook: { value: new THREE.Vector2() },
    uPalm: { value: new THREE.Vector2(0.742, 0.937) }, uTime: { value: 0 }, uOpacity: { value: 1 }, uRelief: { value: 0 }, uSway: { value: new THREE.Vector2() }, uRot: { value: new THREE.Matrix3() },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: figureVertex, fragmentShader: figureFragment, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, low ? 48 : 96, low ? 48 : 96), mat); scene.add(mesh);
  const rot3 = new THREE.Matrix3(), rot4 = new THREE.Matrix4();
  let cw = 2, ch = 2, boxW = 1, boxH = 1;

  /** `w`,`h` = the figure box in CSS px; the canvas is that box plus `pad` on each side. */
  function resize(w, h) {
    boxW = w; boxH = h; cw = Math.max(2, Math.round(w * (1 + 2 * pad))); ch = Math.max(2, Math.round(h * (1 + 2 * pad)));
    renderer.setSize(cw, ch, false); canvas.style.width = `${cw}px`; canvas.style.height = `${ch}px`;
    cam.aspect = cw / ch; cam.fov = FOV; cam.position.set(0, 0, (ch / 2) / Math.tan((FOV * Math.PI) / 360)); cam.updateProjectionMatrix();
    mesh.scale.set(w, h, 1); uniforms.uRelief.value = h * 0.1; uniforms.uSway.value.set(0.0045, 0.003);   // sway is in plane units (fractions of the box)
  }
  function update({ lookX = 0, lookY = 0, t = 0 } = {}) {
    if (broken) return;
    const r = lookRotation(lookX, lookY, t);
    mesh.rotation.set(r.x, r.y, r.z); mesh.updateMatrixWorld();
    uniforms.uRot.value.copy(rot3.setFromMatrix4(rot4.makeRotationFromEuler(mesh.rotation)));     // rotation only, not the box scale
    uniforms.uTime.value = t; uniforms.uLook.value.set(lookX, lookY);
    renderer.render(scene, cam);
  }
  function destroy() { mesh.geometry.dispose(); mat.dispose(); tex.dispose(); depthTex.dispose(); renderer.dispose(); canvas.remove(); }
  return { canvas, resize, update, destroy, get box() { return { w: boxW, h: boxH, pad }; } };
}
