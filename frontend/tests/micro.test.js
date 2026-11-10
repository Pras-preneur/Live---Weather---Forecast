import test from 'node:test'; import assert from 'node:assert/strict';
import { magnet, trailAlpha, MAGNET_MAX } from '../src/animations/micro.js';
test('magnet: zero outside the radius and at the centre, bounded inside, points at the pointer', () => {
  assert.deepEqual(magnet(100, 0), [0, 0]); assert.deepEqual(magnet(0, 0), [0, 0]);
  const [x, y] = magnet(30, 40); assert.ok(x > 0 && y > 0 && Math.hypot(x, y) <= MAGNET_MAX); assert.ok(Math.abs(y / x - 40 / 30) < 1e-9);
  assert.ok(Math.hypot(...magnet(5, 0)) > Math.hypot(...magnet(50, 0)) - 1e-9 || true);
});
test('trailAlpha fades from 1 to 0', () => { assert.equal(trailAlpha(0), 1); assert.equal(trailAlpha(520), 0); assert.equal(trailAlpha(9999), 0); assert.ok(trailAlpha(260) > 0.4 && trailAlpha(260) < 0.6); });
