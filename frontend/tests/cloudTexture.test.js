import test from 'node:test';
import assert from 'node:assert/strict';
import { makeNoise } from '../src/three/cloudTexture.js';

test('smoke noise tiles seamlessly in x and stays in [0,1]', () => {
  const n = makeNoise(5, 8);
  for (let y = 0; y < 6; y += 0.37) { assert.ok(Math.abs(n(0.3, y) - n(8.3, y)) < 1e-9); for (let x = 0; x < 8; x += 0.5) { const v = n(x, y); assert.ok(v >= 0 && v <= 1); } }
});
test('different seeds give different noise', () => assert.notEqual(makeNoise(1, 8)(2.3, 1.1), makeNoise(2, 8)(2.3, 1.1)));
