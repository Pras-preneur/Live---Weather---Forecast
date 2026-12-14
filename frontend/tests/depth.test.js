import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceInside, buildDepth, planes } from '../src/utils/depth.js';

const disc = (w, h, r) => { const a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Math.hypot(x - w / 2, y - h / 2) < r ? 255 : 0; return a; };

test('distance is 0 outside and grows towards the middle of a shape', () => {
  const w = 41, a = disc(w, w, 15), m = a.map((v) => (v ? 1 : 0)), d = distanceInside(m, w, w);
  assert.equal(d[0], 0); assert.ok(d[20 * w + 20] > d[20 * w + 8]); assert.ok(d[20 * w + 8] > 0);
  assert.ok(Math.abs(d[20 * w + 20] - 15) < 3, String(d[20 * w + 20]));
});
test('depth is a rounded relief: zero outside, highest in the middle, smooth', () => {
  const w = 61, dep = buildDepth(disc(w, w, 24), w, w, null, { radius: 14 });
  assert.equal(dep[0], 0); const mid = dep[30 * w + 30], edge = dep[30 * w + 8], near = dep[30 * w + 12];
  assert.ok(mid > near && near > edge, `${mid} ${near} ${edge}`); assert.ok(mid >= 240);
  for (let x = 1; x < w; x++) assert.ok(Math.abs(dep[30 * w + x] - dep[30 * w + x - 1]) < 60, 'no cliffs');
});
test('bright pixels sit slightly nearer than dark ones', () => {
  const w = 41, a = disc(w, w, 17), dark = new Uint8Array(w * w), bright = new Uint8Array(w * w).fill(255);
  assert.ok(buildDepth(a, w, w, bright, { radius: 8 })[20 * w + 20] >= buildDepth(a, w, w, dark, { radius: 8 })[20 * w + 20]);
});
test('planes splits RGBA into alpha and luma', () => {
  const p = planes(new Uint8Array([255, 255, 255, 200, 0, 0, 0, 0]), 2, 1); assert.deepEqual([...p.alpha], [200, 0]); assert.equal(p.luma[0], 255); assert.equal(p.luma[1], 0);
});
