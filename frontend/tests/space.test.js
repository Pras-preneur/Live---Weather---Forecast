import test from 'node:test';
import assert from 'node:assert/strict';
import { makeStars, stepStars, rng } from '../src/three/space.js';

test('space: deterministic stars with three-ish depth layers', () => {
  const a = makeStars(300, 5), b = makeStars(300, 5);
  assert.deepEqual(a, b);
  assert.ok(a.every((s) => s.z >= 0.15 && s.z <= 1 && s.d >= 0 && s.d <= 1));
  assert.ok(a.some((s) => s.z < 0.4) && a.some((s) => s.z > 0.8));
});
test('space: stars move outward, nearer ones faster, and recycle off-screen', () => {
  const near = { a: 0, d: 0.3, z: 1 }, far = { a: 0, d: 0.3, z: 0.15 };
  stepStars([near, far], 1);
  assert.ok(near.d - 0.3 > far.d - 0.3 && far.d > 0.3);
  const gone = { a: 1, d: 1.24, z: 1 }; stepStars([gone], 5);
  assert.ok(gone.d < 0.2);
  assert.ok(rng(1)() >= 0);
});
