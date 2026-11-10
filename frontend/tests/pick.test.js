import test from 'node:test'; import assert from 'node:assert/strict';
import { screenToLatLon, latLonToScreen, dragToRotation } from '../src/utils/pick.js';
import { faceRotation, INDIA_CENTER } from '../src/utils/geo.js';
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
test('the point a globe is turned to face is at the screen centre', () => {
  const f = faceRotation(INDIA_CENTER.lat, INDIA_CENTER.lon);
  const p = screenToLatLon(0, 0, 200, f.yaw, f.pitch); close(p.lat, INDIA_CENTER.lat, 1e-4); close(p.lon, INDIA_CENTER.lon, 1e-4);
  const s = latLonToScreen(INDIA_CENTER.lat, INDIA_CENTER.lon, 200, f.yaw, f.pitch); close(s.dx, 0, 1e-6); close(s.dy, 0, 1e-6); assert.ok(s.front);
});
test('round trip: project a place, pick it back', () => {
  for (const [lat, lon, yaw, pitch] of [[28.6, 77.2, -0.4, 0.3], [13, 80.3, 0.2, 0.39], [9.9, 76.3, -1.1, 0.1], [34.1, 77.6, 0.5, 0.5]]) {
    const s = latLonToScreen(lat, lon, 240, yaw, pitch); if (!s.front) continue;
    const p = screenToLatLon(s.dx, s.dy, 240, yaw, pitch); close(p.lat, lat, 1e-6); close(p.lon, lon, 1e-6);
  }
});
test('off the disc and far side', () => { assert.equal(screenToLatLon(300, 0, 200, 0, 0), null); assert.equal(latLonToScreen(0, 180, 100, 0, 0).front, false); });
test('north is up and east is right when facing India', () => {
  const f = faceRotation(22.5, 79.5); const n = latLonToScreen(30, 79.5, 200, f.yaw, f.pitch), e = latLonToScreen(22.5, 90, 200, f.yaw, f.pitch);
  assert.ok(n.dy < 0, 'north should be above centre'); assert.ok(e.dx > 0, 'east should be right of centre');
});
test('drag scales with radius', () => { assert.ok(dragToRotation(100, 0, 200).dYaw > dragToRotation(100, 0, 400).dYaw); });
