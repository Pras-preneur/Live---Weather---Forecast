import test from 'node:test';
import assert from 'node:assert/strict';
import { ringProgress, pulseAt, earthParams, ringsFromGeoJSON, BORDER_FRAG, BORDER_VERT } from '../src/three/borderPulse.js';
import { TIERS } from '../src/three/quality.js';
import { INDIA_RINGS } from '../src/data/landData.js';

test('ringProgress is monotonic, starts at 0 and closes at 1', () => {
  const { s } = ringProgress(INDIA_RINGS[0]);
  assert.equal(s.length, INDIA_RINGS[0].length + 1); assert.equal(s[0], 0); assert.ok(Math.abs(s.at(-1) - 1) < 1e-9);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] >= s[i - 1]);
});
test('pulse peaks at its head, trails behind and wraps', () => {
  const o = { speed: 0.1, count: 1, width: 0.04 };
  assert.ok(pulseAt(0.5, 5, o) > 0.99);            // head = 0.5 at t=5
  assert.ok(pulseAt(0.47, 5, o) > pulseAt(0.53, 5, o));   // tail trails behind the head, lead is short
  assert.ok(pulseAt(0.9, 5, o) < 0.01);
  assert.ok(pulseAt(0.0, 9.99, o) > 0.5);          // wraps across the seam
});
test('more pulses lights more of the ring', () => {
  const sum = (n) => { let a = 0; for (let i = 0; i < 200; i++) a += pulseAt(i / 200, 1.3, { count: n }); return a; };
  assert.ok(sum(3) > sum(1) * 2);
});
test('earthParams follows the tier', () => {
  const u = earthParams(TIERS.ultra), l = earthParams(TIERS.low), m = earthParams(null);
  assert.ok(u.maskW > l.maskW); assert.equal(l.maskW, 1024); assert.equal(u.photoW, 8192); assert.equal(u.bloom, true); assert.equal(l.bloom, false);
  assert.ok(u.pulses >= m.pulses && m.pulses >= l.pulses); assert.ok(u.sphereSeg >= l.sphereSeg);
  assert.equal(m.maskW, 2048);
});
test('ringsFromGeoJSON handles polygons, multipolygons and collections', () => {
  const sq = [[0, 0], [1, 0], [1, 1], [0, 0]];
  assert.equal(ringsFromGeoJSON({ type: 'Polygon', coordinates: [sq] }).length, 1);
  assert.equal(ringsFromGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[sq], [sq, sq]] } }] }).length, 3);
  assert.deepEqual(ringsFromGeoJSON(null), []);
});
test('shader sources expose the uniforms the Earth sets', () => {
  for (const u of ['uTime', 'uOpacity', 'uSpeed', 'uWidth', 'uCount', 'uBase', 'uHot']) assert.ok(BORDER_FRAG.includes(u));
  assert.ok(BORDER_VERT.includes('aS'));
});
