import { test } from 'node:test';
import assert from 'node:assert/strict';
import { starCount, shootingDelay, initialMode, makeWatchdog, normalizePointer, LAYERS } from '../src/three/skyMath.js';

test('star count scales with area, halves in low power, and is capped', () => {
  const full = starCount(1920, 1080, LAYERS[0].density);
  assert.ok(full > 300 && full <= 900);
  assert.ok(starCount(1920, 1080, LAYERS[0].density, true) <= full / 2 + 1);
  assert.equal(starCount(8000, 8000, 0.01), 900);
  assert.equal(starCount(10, 10, 0.00001), 8);
});

test('shooting star delay stays inside its range', () => {
  assert.equal(shootingDelay(0), 6); assert.equal(shootingDelay(1), 14);
  assert.equal(shootingDelay(0, true), 16); assert.equal(shootingDelay(1, true), 30);
});

test('initial mode: reduced motion wins, saved choice next, then device hints', () => {
  assert.equal(initialMode({ reducedMotion: true, saved: '0' }), 'static');
  assert.equal(initialMode({ saved: '1' }), 'low');
  assert.equal(initialMode({ saved: '0', cores: 2 }), 'full');
  assert.equal(initialMode({ cores: 4 }), 'low');
  assert.equal(initialMode({ memory: 2 }), 'low');
  assert.equal(initialMode({ saveData: true }), 'low');
  assert.equal(initialMode({ cores: 8, memory: 8 }), 'full');
});

test('watchdog only trips after a sustained run of slow frames', () => {
  const w = makeWatchdog({ slowMs: 26, limit: 5 });
  assert.equal([30, 30, 30, 30].map(w).pop(), false);
  assert.equal(w(30), true);
  const w2 = makeWatchdog({ slowMs: 26, limit: 5 });
  for (let i = 0; i < 20; i += 1) assert.equal(w2(i % 2 ? 30 : 10), false); // occasional spikes are forgiven
});

test('pointer normalisation', () => {
  assert.deepEqual(normalizePointer(0, 0, 100, 100), [-1, -1]);
  assert.deepEqual(normalizePointer(50, 50, 100, 100), [0, 0]);
  assert.deepEqual(normalizePointer(500, -20, 100, 100), [1, -1]);
});
