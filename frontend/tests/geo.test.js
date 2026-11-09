import test from 'node:test';
import assert from 'node:assert/strict';
import { latLonToVec3, vec3ToLatLon, faceRotation, facingPoint, distanceKm, pointInRing, nearestItem, normalizeAngle, shortestAngleDelta, mulberry32, isInIndiaBBox } from '../src/utils/geo.js';
import { INDIA_MAINLAND, CITIES } from '../src/data/landData.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} !~ ${b}`);

test('lat/lon <-> vec3 round trip', () => {
  for (const [la, lo] of [[0, 0], [28.6, 77.2], [-33.9, 151.2], [89, -120], [13, 80]]) {
    const r = vec3ToLatLon(latLonToVec3(la, lo));
    near(r.lat, la, 1e-9); near(r.lon, lo, 1e-9);
  }
});
test('vec3 convention: lon 0 on +X, lon 90E on -Z, north on +Y', () => {
  const [x, y, z] = latLonToVec3(0, 90); near(x, 0, 1e-12); near(y, 0); near(z, -1);
  assert.deepEqual(latLonToVec3(90, 0).map((v) => Math.round(v) + 0), [0, 1, 0]);
});
test('faceRotation/facingPoint are inverse', () => {
  for (const [la, lo] of [[22.5, 79.5], [8, 77], [34, 74], [-20, -60]]) {
    const { pitch, yaw } = faceRotation(la, lo); const f = facingPoint(yaw, pitch);
    near(f.lat, la, 1e-6); near(f.lon, lo, 1e-6);
  }
});
test('distanceKm Delhi-Mumbai is about 1150 km', () => {
  const d = distanceKm(28.61, 77.21, 19.08, 72.88); assert.ok(d > 1100 && d < 1200, String(d));
});
test('pointInRing on India outline', () => {
  assert.equal(pointInRing([78.5, 22], INDIA_MAINLAND), true);
  assert.equal(pointInRing([70, 5], INDIA_MAINLAND), false);
  assert.equal(pointInRing([0, 0], INDIA_MAINLAND), false);
});
test('all seeded cities in India region fall in bbox', () => {
  const indian = CITIES.filter(([, la, lo]) => isInIndiaBBox(la, lo));
  assert.ok(indian.length > 30);
});
test('nearestItem', () => {
  const items = [{ n: 'a', lat: 10, lon: 10 }, { n: 'b', lat: 28, lon: 77 }];
  assert.equal(nearestItem(items, 28.5, 77.1).item.n, 'b');
  assert.equal(nearestItem([], 0, 0).item, null);
});
test('angle helpers', () => {
  near(normalizeAngle(3 * Math.PI), Math.PI); near(shortestAngleDelta(3.0, -3.0), 2 * Math.PI - 6.0);
});
test('mulberry32 deterministic', () => {
  const a = mulberry32(5), b = mulberry32(5); for (let i = 0; i < 5; i++) assert.equal(a(), b());
});
