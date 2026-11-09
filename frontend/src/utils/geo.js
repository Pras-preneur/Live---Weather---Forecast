/**
 * Pure geographic helpers (no DOM, no three.js) so they can be unit tested
 * and shared by the 3D globe and the 2D map.
 *
 * Convention used everywhere: unit sphere, +Y north pole, longitude 0 on +X,
 * longitude +90 (east) on -Z, i.e. exactly the layout of an equirectangular
 * texture on three.js SphereGeometry:
 *   x =  cos(lat) cos(lon)
 *   y =  sin(lat)
 *   z = -cos(lat) sin(lon)
 */
export const DEG = Math.PI / 180;
export const EARTH_RADIUS_KM = 6371;

/** Rough bounding box of India incl. islands: [minLon, minLat, maxLon, maxLat]. */
export const INDIA_BBOX = [68.0, 6.5, 97.6, 37.2];
/** Default focus point (geographic centre of India). */
export const INDIA_CENTER = { lat: 22.5, lon: 79.5 };

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function latLonToVec3(lat, lon, r = 1) {
  const phi = lat * DEG;
  const lam = lon * DEG;
  return [r * Math.cos(phi) * Math.cos(lam), r * Math.sin(phi), -r * Math.cos(phi) * Math.sin(lam)];
}

export function vec3ToLatLon([x, y, z]) {
  const len = Math.hypot(x, y, z) || 1;
  return { lat: Math.asin(clamp(y / len, -1, 1)) / DEG, lon: Math.atan2(-z, x) / DEG };
}

/** Great-circle angular distance in radians (haversine). */
export function angularDistance(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG;
  const dLon = (lon2 - lon1) * DEG;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const distanceKm = (lat1, lon1, lat2, lon2) => angularDistance(lat1, lon1, lat2, lon2) * EARTH_RADIUS_KM;

/** Normalise an angle to (-PI, PI]. */
export function normalizeAngle(a) {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t <= 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/** Signed shortest rotation from angle a to angle b. */
export const shortestAngleDelta = (a, b) => normalizeAngle(b - a);

/**
 * Euler angles (rotation.set(pitch, yaw, 0, 'XYZ')) that turn the globe so
 * that (lat, lon) faces a camera on +Z looking at the origin, north up.
 */
export function faceRotation(lat, lon) {
  const [x, , z] = latLonToVec3(lat, lon);
  return { pitch: lat * DEG, yaw: -Math.atan2(x, z) };
}

/** Which (lat, lon) currently faces the camera for a given globe yaw/pitch. */
export function facingPoint(yaw, pitch) {
  // inverse of faceRotation: undo pitch about X, then yaw about Y, on the +Z axis
  const y1 = Math.sin(pitch);
  const z1 = Math.cos(pitch);
  const x = Math.sin(-yaw) * z1;
  const z = Math.cos(-yaw) * z1;
  return vec3ToLatLon([x, y1, z]);
}

export function inBBox(lat, lon, [minLon, minLat, maxLon, maxLat] = INDIA_BBOX) {
  return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
}
export const isInIndiaBBox = (lat, lon) => inBBox(lat, lon, INDIA_BBOX);

/** Ray casting point-in-polygon. ring = [[lon, lat], ...]; point = [lon, lat]. */
export function pointInRing([px, py], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Polygon with holes: first ring is the outer ring, the rest are holes. */
export function pointInPolygon(point, rings) {
  if (!rings.length || !pointInRing(point, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing(point, rings[i])) return false;
  return true;
}

/** Distance (degrees, planar) from a point to the nearest edge of a ring. */
export function distanceToRingDeg([px, py], ring) {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j];
    const [x2, y2] = ring[i];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = dx || dy ? clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy), 0, 1) : 0;
    best = Math.min(best, Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)));
  }
  return best;
}

/**
 * Nearest item (by great-circle distance) to a lat/lon.
 * @param {Array<{lat:number, lon:number}>} items
 * @returns {{ item: object|null, distanceKm: number }}
 */
export function nearestItem(items, lat, lon, filter) {
  let best = null;
  let bestD = Infinity;
  for (const it of items) {
    if (filter && !filter(it)) continue;
    const d = angularDistance(lat, lon, it.lat, it.lon);
    if (d < bestD) {
      bestD = d;
      best = it;
    }
  }
  return { item: best, distanceKm: best ? bestD * EARTH_RADIUS_KM : Infinity };
}

/** Mulberry32: small seeded PRNG so the procedural texture is identical every load. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
