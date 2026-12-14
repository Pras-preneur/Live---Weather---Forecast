import test from 'node:test';
import assert from 'node:assert/strict';
import { power3InOut, expoIn, expoOut, expoInOut, sineInOut, steps, cubicBezier, EASE, stagger, floatParams, scrollProgress, mapRange, timeline, FLOAT, DUR } from '../src/animations/motion.js';

test('easings hit 0 and 1 and are monotonic', () => {
  for (const [n, f] of Object.entries({ power3InOut, expoIn, expoOut, expoInOut, sineInOut, ui: EASE.ui })) {
    assert.ok(Math.abs(f(0)) < 1e-6 && Math.abs(f(1) - 1) < 1e-6, n);
    let prev = -1; for (let i = 0; i <= 100; i++) { const v = f(i / 100); assert.ok(v >= prev - 1e-9, `${n} @${i}`); prev = v; }
  }
});
test('expoIn is the hard acceleration of reference D', () => { assert.ok(expoIn(0.5) < 0.04); assert.ok(expoIn(0.9) > 0.45); });
test('steps(n) holds then jumps (reference C glitch)', () => { const s = steps(4); assert.deepEqual([0, 0.24, 0.26, 0.74, 0.99].map(s), [0, 0, 0.25, 0.5, 0.75]); });
test('cubicBezier matches the linear case', () => { const f = cubicBezier(0, 0, 1, 1); for (const x of [0.1, 0.5, 0.9]) assert.ok(Math.abs(f(x) - x) < 1e-3); });
test('stagger', () => {
  assert.deepEqual(stagger(3, 0.1), [0, 0.1, 0.2]);
  assert.deepEqual(stagger(3, 0.1, 'end'), [0.2, 0.1, 0]);
  assert.deepEqual(stagger(3, 0.1, 'center').map((x) => +x.toFixed(2)), [0.1, 0, 0.1]);
});
test('floatParams: inside the token ranges, varied per element, deterministic', () => {
  const ps = Array.from({ length: 20 }, (_, i) => floatParams(i));
  for (const p of ps) { assert.ok(p.amp >= FLOAT.ampMin && p.amp <= FLOAT.ampMax); assert.ok(p.dur >= FLOAT.periodMin && p.dur <= FLOAT.periodMax); assert.ok(p.delay <= 0); }
  assert.ok(new Set(ps.map((p) => p.delay.toFixed(2))).size > 15);
  assert.deepEqual(floatParams(3), floatParams(3));
});
test('scrollProgress and mapRange', () => {
  assert.equal(scrollProgress(900, 300, 1000), 0); assert.equal(scrollProgress(100, 300, 1000), 1); assert.ok(Math.abs(scrollProgress(500, 300, 1000) - 0.5) < 1e-9);
  assert.equal(mapRange(5, 0, 10, 100, 200), 150); assert.equal(mapRange(-5, 0, 10), 0);
});
test('timeline duration and playback (reduced-motion path resolves at once)', async () => {
  const log = [];
  const tl = timeline().add(0, { duration: 0.5, immediate: true, onUpdate: (e) => log.push(['a', e]) }).add(1, { duration: 2, immediate: true, onUpdate: (e) => log.push(['b', e]) });
  assert.equal(tl.duration, 3);
  await tl.play().finished;
  assert.deepEqual(log, [['a', 1], ['b', 1]]);
  assert.equal(DUR.transition, 2);
});
