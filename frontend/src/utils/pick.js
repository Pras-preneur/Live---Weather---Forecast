import { vec3ToLatLon, latLonToVec3 } from './geo.js';

/**
 * Screen <-> globe maths for the orthographic hero Earth (no DOM, unit tested).
 * The globe mesh is rotated with three.js Euler order 'XYZ' (pitch about X, yaw about Y), so
 * world = Rx(pitch) * Ry(yaw) * local. The camera looks down -Z, +X is right, +Y is up.
 */
const rx = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
const ry = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

/** Pointer offset from the Earth's centre (px, y down) -> {lat, lon}, or null if off the disc. */
export function screenToLatLon(dx, dy, r, yaw, pitch) {
  const nx = dx / r, ny = -dy / r, d2 = nx * nx + ny * ny;
  if (d2 > 1) return null;
  const world = [nx, ny, Math.sqrt(1 - d2)];
  return vec3ToLatLon(ry(rx(world, -pitch), -yaw));
}

/** lat/lon -> {dx, dy, front} on screen (front = on the visible hemisphere). */
export function latLonToScreen(lat, lon, r, yaw, pitch) {
  const w = rx(ry(latLonToVec3(lat, lon), yaw), pitch);
  return { dx: w[0] * r, dy: -w[1] * r, front: w[2] > 0 };
}

/** Radians of rotation for a drag of (dx, dy) px on an Earth of radius r: one radius ~ one radian. */
export const dragToRotation = (dx, dy, r) => ({ dYaw: dx / Math.max(20, r), dPitch: dy / Math.max(20, r) });
