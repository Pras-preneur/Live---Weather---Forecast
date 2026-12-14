import test from 'node:test';
import assert from 'node:assert/strict';
import { smooth, sceneAt, layout, progressOf, smoothTo } from '../src/animations/scrollScene.js';

test('smooth() clamps and is monotonic', () => {
  assert.equal(smooth(0, 1, -1), 0); assert.equal(smooth(0, 1, 2), 1);
  let prev = -1; for (let i = 0; i <= 20; i++) { const v = smooth(0.2, 0.8, i / 20); assert.ok(v >= prev); prev = v; }
});
test('start: Earth rests among the planets, solar system fully visible, no cards', () => {
  const s = sceneAt(0, 1366, 800);
  assert.deepEqual([s.earth.x, s.earth.y, s.earth.r].map(Math.round), [s.layout.earth0.x, s.layout.earth0.y, s.layout.earth0.r].map(Math.round));
  assert.equal(s.solar.opacity, 1); assert.equal(s.cards, 0); assert.equal(s.pins, 0); assert.equal(s.title.opacity, 1); assert.equal(s.interactive, 0);
});
test('end: Earth is the centrepiece, solar system gone, cards in', () => {
  const s = sceneAt(1, 1366, 800);
  assert.ok(Math.abs(s.earth.x - 683) < 1 && Math.abs(s.earth.y - 400) < 1);
  assert.ok(s.earth.r > 1.15 * s.layout.earth0.r); assert.equal(s.solar.opacity, 0); assert.equal(s.cards, 1); assert.equal(s.earth.spin, 1); assert.equal(s.interactive, 1);
});
test('scrubbed and reversible: same p gives the same scene', () => {
  const a = sceneAt(0.37, 1000, 700), b = (sceneAt(0.9, 1000, 700), sceneAt(0.37, 1000, 700));
  assert.deepEqual(a, b);
});
test('Earth grows monotonically as it approaches the camera', () => {
  let prev = 0; for (let i = 0; i <= 40; i++) { const r = sceneAt(i / 40, 1366, 800).earth.r; assert.ok(r >= prev - 1e-9); prev = r; }
});
test('the Earth is the interface for the whole second half (a long dwell, not a flash)', () => {
  for (const p of [0.6, 0.75, 0.9, 1]) { const s = sceneAt(p, 1366, 800); assert.equal(s.interactive, 1); assert.equal(s.cards, 1); assert.equal(s.earth.spin, 1); }
});
test('the Earth start is fully on screen, right of the headline on wide screens', () => {
  for (const [w, h] of [[1366, 800], [1920, 1080], [1100, 700], [390, 844], [768, 1024]]) {
    const { earth0: e, wide } = layout(w, h);
    assert.ok(e.x - e.r >= 0 && e.x + e.r <= w && e.y - e.r >= 0 && e.y + e.r <= h, `${w}x${h}`);
    if (wide) assert.ok(e.x - e.r > w * 0.45, 'clear of the headline');
  }
});
test('progressOf + smoothTo', () => {
  assert.equal(progressOf(0, 0, 2400, 800), 0); assert.equal(progressOf(1600, 0, 2400, 800), 1); assert.equal(progressOf(800, 0, 2400, 800), 0.5);
  assert.equal(smoothTo(0, 1, 5), 1); const v = smoothTo(0, 1, 0.016); assert.ok(v > 0 && v < 0.2);
});
