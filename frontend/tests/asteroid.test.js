import test from 'node:test';
import assert from 'node:assert/strict';
import { shadeAsteroid, silhouette, noise3, RES } from '../src/three/asteroid.js';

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
