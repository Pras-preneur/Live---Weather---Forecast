import test from 'node:test';
import assert from 'node:assert/strict';
import { zigLean, zigBob, zigSpinBoost } from '../src/components/zigEarth.js';

test('lean follows the direction of travel and is clamped', () => {
  assert.equal(zigLean(0), 0); assert.ok(zigLean(5) > 0 && zigLean(-5) < 0); assert.equal(zigLean(500), 9); assert.equal(zigLean(-500), -9);
});
test('bob is a bounded sine', () => {
  assert.equal(Math.round(zigBob(0)), 0); assert.ok(Math.abs(zigBob(1.75)) <= 8.0001); assert.ok(Math.abs(zigBob(1.75) - 8) < 1e-9);
});
test('scrolling speeds the spin up, capped', () => {
  assert.equal(zigSpinBoost(0), 0); assert.ok(zigSpinBoost(40) > zigSpinBoost(10)); assert.equal(zigSpinBoost(100000), 1.5); assert.equal(zigSpinBoost(-40), zigSpinBoost(40));
});
