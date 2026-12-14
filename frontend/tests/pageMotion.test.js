import test from 'node:test';
import assert from 'node:assert/strict';
import { tiltAngles, isNightIST, sceneSpec, staggerDelay } from '../src/animations/pageMotion.js';

test('tiltAngles is centred at 0 and clamps', () => {
  const c = tiltAngles(0.5, 0.5); assert.equal(c.rx, -0); assert.equal(c.ry, 0);
  const e = tiltAngles(9, -9, 8); assert.equal(e.ry, 8); assert.equal(e.rx, 8); assert.equal(e.gx, 100);
  assert.ok(tiltAngles(0.9, 0.5).ry > 0 && tiltAngles(0.5, 0.9).rx < 0);
});
test('isNightIST uses India time', () => {
  assert.equal(isNightIST(new Date('2026-06-01T06:30:00Z')), false);   // 12:00 IST
  assert.equal(isNightIST(new Date('2026-06-01T14:00:00Z')), true);    // 19:30 IST
  assert.equal(isNightIST(new Date('2026-06-01T21:00:00Z')), true);    // 02:30 IST
  assert.equal(isNightIST(new Date('2026-06-01T00:30:00Z')), false);   // 06:00 IST
});
test('sceneSpec picks layers per condition and time', () => {
  const s = sceneSpec('clear', false); assert.ok(s.sun && !s.moon && !s.stars && s.clouds === 0);
  const n = sceneSpec('clear', true); assert.ok(n.moon && n.stars && !n.sun);
  const st = sceneSpec('storm', true); assert.ok(st.lightning && st.drops > 0 && !st.stars && !st.moon);
  assert.ok(sceneSpec('snow').flakes > 0); assert.ok(sceneSpec('fog').fog); assert.equal(sceneSpec('weird').kind, 'cloud');
  assert.ok(sceneSpec('drizzle').drops > 0 && sceneSpec('rain').clouds === 3);
});
test('staggerDelay is capped', () => { assert.ok(Math.abs(staggerDelay(2) - 0.14) < 1e-9); assert.equal(staggerDelay(100), 0.5); });
