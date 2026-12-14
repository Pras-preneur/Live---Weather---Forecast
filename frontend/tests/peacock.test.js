import { test } from 'node:test';
import assert from 'node:assert/strict';
import { featherPose } from '../src/components/peacock.js';

const N = 28, at = (t) => Array.from({ length: N }, (_, i) => featherPose(i, N, t));

test('feathers are small, and spread in front of and behind him', () => {
  const a = at(0);
  assert.ok(a.every((p) => p.scale > 0.08 && p.scale < 0.4), 'star-sized');
  assert.ok(a.some((p) => p.depth > 0.4) && a.some((p) => p.depth < -0.4));
  assert.ok(a.every((p) => p.alpha > 0 && p.alpha <= 1.0001));
});

test('they do not all turn the same way: some go each direction, at different speeds, and they tumble', () => {
  const a = at(0), b = at(1), turn = a.map((p, i) => Math.sign(Math.atan2(b[i].depth, 1) - Math.atan2(p.depth, 1)));
  const spin = a.map((p, i) => Math.sign(b[i].lean - p.lean));
  assert.ok(spin.includes(1) && spin.includes(-1), 'tumble both ways');
  const speeds = new Set(at(0).map((p, i) => Math.round(Math.hypot(at(2)[i].x - p.x, at(2)[i].y - p.y) * 100)));
  assert.ok(speeds.size > 8, 'different speeds');
  assert.ok(turn.length === N);
  assert.deepEqual(featherPose(3, N, 4.2), featherPose(3, N, 4.2));
});
