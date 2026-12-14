import test from 'node:test';
import assert from 'node:assert/strict';
import { tunnelState, holeStart, COVER_AT, FADE_OUT, tunnelDpr, dopplerAlpha, orbitSpeed } from '../src/components/tunnel.js';

test('tunnel: the hole grows exponentially (hard acceleration) and fills the screen at the cover moment', () => {
  const a = tunnelState(0, 1366, 800), b = tunnelState(COVER_AT * 0.5, 1366, 800), c = tunnelState(COVER_AT, 1366, 800);
  assert.ok(a.holeR < 30 && b.holeR < 200, `${a.holeR} ${b.holeR}`);
  assert.ok(c.holeR > Math.hypot(1366, 800) * 0.6, 'covers the corners at the cover moment');
  assert.ok(c.holeR - b.holeR > 5 * (b.holeR - a.holeR), 'most of the growth happens late');
});
test('tunnel: glyphs stretch, spokes and plunge arrive in order, hole drifts to the centre', () => {
  const t = (s) => tunnelState(s, 1000, 600);
  assert.ok(t(0).stretch === 1 && t(1.2).stretch > 3);
  assert.ok(t(0.5).spokes < 0.3 && t(1.2).spokes > 0.9);
  assert.ok(t(0.8).plunge === 0 && t(1.5).plunge === 1);
  const s0 = holeStart(1000, 600); assert.deepEqual([t(0).cx, t(0).cy], [s0.x, s0.y]);
  assert.deepEqual([t(COVER_AT).cx, t(COVER_AT).cy], [500, 300]);
});
test('tunnel: dark ramps in first, fade-out only after the cover moment', () => {
  const t = (s) => tunnelState(s, 1000, 600);
  assert.equal(t(0).dark, 0); assert.equal(t(0.6).dark, 1);
  assert.equal(t(COVER_AT).fadeOut, 0); assert.equal(t(COVER_AT + FADE_OUT).fadeOut, 1); assert.ok(t(COVER_AT + 0.3).fadeOut > 0.2);
});

test('tunnelDpr uses real device resolution per tier', () => {
  assert.equal(tunnelDpr('high', 2), 2); assert.equal(tunnelDpr('ultra', 3), 2); assert.equal(tunnelDpr('medium', 2), 1.5); assert.equal(tunnelDpr('low', 2), 1); assert.equal(tunnelDpr('high', 0), 1); assert.equal(tunnelDpr(undefined, 2), 2);
});
test('the approaching side of the disk is brighter (Doppler beaming)', () => {
  assert.ok(dopplerAlpha(0) > dopplerAlpha(Math.PI)); assert.ok(dopplerAlpha(0) <= 1 && dopplerAlpha(Math.PI) >= 0.25);
});
test('inner orbits are faster than outer ones', () => { assert.ok(orbitSpeed(1.3) > orbitSpeed(3)); assert.ok(orbitSpeed(0.2) === orbitSpeed(1)); });
