import test from 'node:test';
import assert from 'node:assert/strict';
import { fibonacciSphere, isLand, buildCloud, projectPoint, glitchPlan, createProgress, shownProgress, cloudSize, pointIsIndia } from '../src/components/preloader.js';

test('fibonacciSphere covers the globe evenly', () => {
  const p = fibonacciSphere(1000);
  assert.equal(p.length, 1000);
  assert.ok(p.every((q) => Math.abs(q.lat) <= 90 && q.lon >= -180 && q.lon <= 180));
  const north = p.filter((q) => q.lat > 0).length; assert.ok(Math.abs(north - 500) < 5);
});
test('land mask lookup and India test', () => {
  const m = new Uint8Array(360 * 180); m[(90 - 22) * 360 + (80 + 180)] = 255;
  assert.equal(isLand(m, 80.4, 21.5), true); assert.equal(isLand(m, -30, 0), false);
  assert.equal(pointIsIndia(78.5, 22), true); assert.equal(pointIsIndia(2, 48), false);
});
test('buildCloud keeps only land points, deterministic', () => {
  const m = new Uint8Array(360 * 180).fill(255);
  const a = buildCloud(m, 200, 3), b = buildCloud(m, 200, 3);
  assert.equal(a.length, 200); assert.deepEqual(a[7], b[7]);
  const none = buildCloud(new Uint8Array(360 * 180), 50); assert.equal(none.length, 0);
});
test('projectPoint: India centre faces the camera when yaw/pitch are set for it', () => {
  const s = projectPoint(79.5, 22.5, -79.5 * Math.PI / 180, 22.5 * Math.PI / 180, 500, 400, 100);
  assert.ok(Math.abs(s.x - 500) < 1e-6 && Math.abs(s.y - 400) < 1e-6 && s.z > 0.999);
  const back = projectPoint(79.5 + 180, 22.5, -79.5 * Math.PI / 180, 22.5 * Math.PI / 180, 500, 400, 100);
  assert.ok(back.z < 0, 'the far side faces away');
  const scattered = projectPoint(79.5, 22.5, -79.5 * Math.PI / 180, 22.5 * Math.PI / 180, 500, 400, 100, { sx: 1, sy: 0, sz: 0 }, 1);
  assert.ok(scattered.x > 550);
});
test('glitchPlan is stepped (constant inside a 120 ms bucket), bounded and silent at zero intensity', () => {
  assert.deepEqual(glitchPlan(1.01, 0, 1000, 800), { slices: [], blocks: [] });
  assert.deepEqual(glitchPlan(1.0, 1, 1000, 800), glitchPlan(1.1, 1, 1000, 800));
  let bursts = 0; for (let i = 0; i < 400; i++) { const g = glitchPlan(i * 0.12, 0.8, 1000, 800); if (g.slices.length) bursts++; for (const s of g.slices) assert.ok(s.y >= 0 && s.y <= 800 && Math.abs(s.dx) < 1000 * 0.09 * 1.8 / 2 + 1); }
  assert.ok(bursts > 60 && bursts < 260, String(bursts));
});
test('real progress is the weighted share of finished tasks', () => {
  const p = createProgress(); const a = p.add('fonts', 1), b = p.add('session', 2), c = p.add('ui', 3);
  assert.equal(p.value(), 0); assert.equal(p.current(), 'fonts');
  a.done(); assert.ok(Math.abs(p.value() - 1 / 6) < 1e-9); b.done(); c.done(); assert.equal(p.value(), 1); assert.equal(p.current(), 'READY');
});
test('shown progress follows the real value but not faster than the clock; 7 s hard stop', () => {
  let s = 0; for (let i = 0; i < 100; i++) s = shownProgress(s, 1, 0.5, 0.05);   // everything loaded at 0.5 s
  assert.ok(s <= 0.5 / 3.2 + 1e-9, 'cannot outrun the minimum scan time');
  s = 0; for (let i = 0; i < 100; i++) s = shownProgress(s, 0.4, 5, 0.05); assert.ok(Math.abs(s - 0.4) < 0.01);
  s = 0; for (let i = 0; i < 200; i++) s = shownProgress(s, 0.1, 8, 0.05); assert.ok(s > 0.99);
});
test('cloud size by tier and screen', () => { assert.ok(cloudSize('ultra') > cloudSize('high') && cloudSize('high') > cloudSize('low')); assert.ok(cloudSize('high', 390) < cloudSize('high', 1366)); });
