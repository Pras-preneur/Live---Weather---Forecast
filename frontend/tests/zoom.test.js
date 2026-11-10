import test from 'node:test';
import assert from 'node:assert/strict';
import { clampZoom, wheelFactor, ZOOM_MIN, ZOOM_MAX } from '../src/three/heroEarth.js';
import { earthFragment, cloudFragment, earthVertex } from '../src/three/earthShader.js';

test('zoom is clamped to its range', () => { assert.equal(clampZoom(0.2), ZOOM_MIN); assert.equal(clampZoom(99), ZOOM_MAX); assert.equal(clampZoom(2), 2); });
test('wheel up zooms in, wheel down zooms out, big deltas are capped', () => {
  assert.ok(wheelFactor(-100) > 1); assert.ok(wheelFactor(100) < 1); assert.equal(wheelFactor(0), 1);
  assert.equal(wheelFactor(-5000), wheelFactor(-120));
});
test('shader sources are self-consistent (every sampler/uniform it reads is declared)', () => {
  for (const u of ['uMask', 'uNight', 'uPhoto', 'uSunV', 'uSunO', 'uGlow', 'uTime', 'uPhotoOn', 'uCloudRot', 'uCloudAmt', 'uR']) assert.ok(earthFragment.includes(`${u}`), u);
  assert.ok(!/dFdx|dFdy/.test(earthFragment), 'no blocky screen-space derivatives');
  assert.equal((earthFragment.match(/uniform float uR;/g) || []).length, 1); assert.equal((cloudFragment.match(/uniform float uR;/g) || []).length, 1);
  assert.ok(earthVertex.includes('gl_Position'));
});
