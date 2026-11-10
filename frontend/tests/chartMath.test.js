import test from 'node:test'; import assert from 'node:assert/strict';
import { niceMax, linePoints } from '../src/utils/chartMath.js';
test('niceMax', () => { assert.equal(niceMax(0), 1); assert.equal(niceMax(NaN), 1); assert.equal(niceMax(3.2), 5); assert.equal(niceMax(72), 100); assert.equal(niceMax(18), 20); assert.equal(niceMax(1), 1); });
test('linePoints spans the box, higher value = smaller y', () => {
  const p = linePoints([0, 5, 10], 100, 40, 4); assert.equal(p[0][0], 4); assert.equal(p[2][0], 96); assert.ok(p[2][1] < p[0][1]); assert.equal(p[0][1], 36); assert.equal(p[2][1], 4);
  assert.deepEqual(linePoints([7], 100, 40).length, 1);
});
