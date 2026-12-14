import test from 'node:test';
import assert from 'node:assert/strict';
import { solarLayout, ringPoint, angleAt, PLANETS, LOOP, TILT, earthAngle } from '../src/three/solarSystem.js';

test('the Earth ring passes exactly through the Earth position', () => {
  for (const [w, h] of [[1366, 800], [1920, 1080], [390, 844]]) {
    const earth = { x: w * 0.64, y: h * 0.54 }, L = solarLayout(w, h, earth), o = L.orbits.find((p) => p.earth);
    const [x, y] = ringPoint(L.sun, o.rx, o.ry, earthAngle, TILT);
    assert.ok(Math.abs(x - earth.x) < 0.5 && Math.abs(y - earth.y) < 0.5, `${w}x${h}`);
  }
});
test('orbits are nested and the Sun sits at the right edge', () => {
  const L = solarLayout(1366, 800); let prev = 0;
  for (const o of L.orbits) { assert.ok(o.rx > prev); prev = o.rx; }
  assert.ok(L.sun.x > 1366 * 0.9);
});
test('every planet makes whole turns per loop, so the video repeats without a jump', () => {
  for (const p of PLANETS.filter((x) => !x.earth)) {
    assert.ok(Number.isInteger(p.turns) && p.turns >= 1);
    const a = angleAt(p, 3.3), b = angleAt(p, 3.3 + LOOP);
    assert.ok(Math.abs(Math.sin(a) - Math.sin(b)) < 1e-9 && Math.abs(Math.cos(a) - Math.cos(b)) < 1e-9);
  }
});
