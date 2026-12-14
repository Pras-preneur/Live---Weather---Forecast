import test from 'node:test';
import assert from 'node:assert/strict';
import { bankLayout, puffAt, ease } from '../src/components/curtain.js';
import { shadeAsteroid, silhouette, noise3, RES } from '../src/three/asteroid.js';

test('curtain: ease is power3.inOut', () => { assert.equal(ease(0), 0); assert.equal(ease(1), 1); assert.ok(Math.abs(ease(0.5) - 0.5) < 1e-9); });
test('curtain: banks are deterministic and sorted back-to-front', () => {
  const a = bankLayout(7), b = bankLayout(7);
  assert.deepEqual(a, b); assert.equal(a.length, 88);
  for (let i = 1; i < a.length; i++) assert.ok(a[i].z >= a[i - 1].z);
});
test('curtain: puffs part outward, grow toward camera, and fade', () => {
  const pf = { u: 0.2, v: 0.5, z: 1, s: 0.5 };
  const c = puffAt(pf, -1, 0, 1000, 800), m = puffAt(pf, -1, 0.5, 1000, 800), e = puffAt(pf, -1, 1, 1000, 800);
  assert.ok(m.x < c.x && e.x < m.x, 'left bank moves left');
  assert.ok(puffAt(pf, 1, 0.5, 1000, 800).x > c.x, 'right bank moves right');
  assert.ok(e.size > c.size); assert.equal(c.alpha, 1); assert.equal(e.alpha, 0);
  const far = puffAt({ ...pf, z: 0 }, -1, 0.5, 1000, 800); assert.ok(Math.abs(far.x - 500) < Math.abs(m.x - 500) + 400);
});
test('asteroid: noise and silhouette stay in range', () => {
  for (let i = 0; i < 50; i++) { const n = noise3(i * 0.7, i * 0.3, i * 0.11); assert.ok(n >= 0 && n <= 1); const r = silhouette(i * 0.4, i); assert.ok(r > 0.8 && r < 1.2); }
});
test('asteroid: shading fills a disc, and cracks add glowing pixels', () => {
  const d = new Uint8ClampedArray(RES * RES * 4), n0 = shadeAsteroid(d, 1, 0), plain = Array.from(d);
  assert.ok(n0 > RES * RES * 0.5 && n0 < RES * RES * 0.85, String(n0));
  assert.equal(d[3], 0, 'corner is transparent');
  shadeAsteroid(d, 1, 1);
  let hot = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 2] < 90) hot++;
  assert.ok(hot > 20, `seams lit: ${hot}`);
  assert.notDeepEqual(Array.from(d), plain);
});
