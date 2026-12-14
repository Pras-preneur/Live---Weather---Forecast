/**
 * Camera maths for the 3D India map (pure, unit-tested). World: x east, y north, z up.
 * yaw 0 looks north from the south; pitch 0 looks straight down, larger tilts toward the horizon.
 */
export const FOV = (30 * Math.PI) / 180;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function cameraPose({ yaw, pitch, dist, target = [0, 0, 0] }) {
  const sp = Math.sin(pitch), dir = [Math.sin(yaw) * sp, -Math.cos(yaw) * sp, Math.cos(pitch)];
  const eye = [target[0] + dir[0] * dist, target[1] + dir[1] * dist, target[2] + dir[2] * dist];
  const fwd = [-dir[0], -dir[1], -dir[2]], right = norm(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
  return { eye, fwd, right, up };
}

/** Column-major view-projection matrix. */
export function viewProj(pose, aspect, near = 0.05, far = 30) {
  const { eye, fwd, right, up } = pose, f = 1 / Math.tan(FOV / 2);
  // view: rows = right, up, -fwd
  const v = [right[0], up[0], -fwd[0], 0, right[1], up[1], -fwd[1], 0, right[2], up[2], -fwd[2], 0, -dot(right, eye), -dot(up, eye), dot(fwd, eye), 1];
  const p = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += p[k * 4 + r] * v[c * 4 + k]; m[c * 4 + r] = s; }
  return m;
}

/** World point -> CSS pixels in a w*h canvas. Returns null when it is behind the camera. */
export function project(pose, aspect, w, h, p) {
  const d = [p[0] - pose.eye[0], p[1] - pose.eye[1], p[2] - pose.eye[2]], z = dot(d, pose.fwd);
  if (z <= 0.01) return null;
  const t = Math.tan(FOV / 2), nx = dot(d, pose.right) / (z * t * aspect), ny = dot(d, pose.up) / (z * t);
  return [(nx * 0.5 + 0.5) * w, (1 - (ny * 0.5 + 0.5)) * h, z];
}

/** Ray (origin, unit direction) through a pixel. */
export function rayFromPixel(pose, aspect, w, h, px, py) {
  const t = Math.tan(FOV / 2), nx = (px / w) * 2 - 1, ny = 1 - (py / h) * 2;
  return { o: pose.eye, d: norm([pose.fwd[0] + pose.right[0] * nx * t * aspect + pose.up[0] * ny * t, pose.fwd[1] + pose.right[1] * nx * t * aspect + pose.up[1] * ny * t, pose.fwd[2] + pose.right[2] * nx * t * aspect + pose.up[2] * ny * t]) };
}

/** Where a ray meets the height field (marching, then bisection). Returns [x, y, z] or null. */
export function pickSurface(ray, heightAt, { zMax = 0.11, extentX = 0.92, extentY = 1, step = 0.01, maxT = 20 } = {}) {
  const { o, d } = ray;
  if (d[2] >= -1e-6) return null;
  let t = Math.max(0, (zMax - o[2]) / d[2]);
  const at = (s) => [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s];
  let prev = t, p = at(t);
  while (t < maxT) {
    p = at(t);
    if (p[2] <= (Math.abs(p[0]) <= extentX && Math.abs(p[1]) <= extentY ? heightAt(p[0], p[1]) : 0)) {
      let lo = prev, hi = t;
      for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2, q = at(mid), hh = Math.abs(q[0]) <= extentX && Math.abs(q[1]) <= extentY ? heightAt(q[0], q[1]) : 0; if (q[2] <= hh) hi = mid; else lo = mid; }
      const r = at(hi); return Math.abs(r[0]) <= extentX && Math.abs(r[1]) <= extentY ? r : null;
    }
    prev = t; t += step;
  }
  return null;
}

/** Keep a value inside [a, b]. */
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Distance that frames the map for a container of this aspect ratio, at zoom 1. */
export const frameDistance = (aspect) => Math.max(2.5, 2.95 / Math.max(0.5, aspect));
