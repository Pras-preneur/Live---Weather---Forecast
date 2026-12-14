import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialMode, makeWatchdog, normalizePointer } from '../src/three/skyMath.js';
import { rng, tileNoise, planetGeometry, chartLayout, ellipsePoint, orbitAngle, deckColour, glint } from '../src/three/skyArt.js';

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

test('the background art is deterministic and tiles sideways without a seam', () => {
  assert.equal(rng(5)(), rng(5)()); assert.notEqual(rng(5)(), rng(6)());
  const n = tileNoise(64, 32, 16, 3);
  assert.ok(n.every((v) => v >= 0 && v <= 1));
  for (let y = 0; y < 32; y++) assert.ok(Math.abs(n[y * 64] - n[y * 64 + 63]) < 0.05);
});

test('the planet arc crosses the lower part of the screen and the glint sits on its limb', () => {
  for (const [W, H] of [[1366, 700], [1920, 1080], [390, 780]]) {
    const g = planetGeometry(W, H);
    assert.ok(g.top > H * 0.5 && g.top < H * 0.8, `limb height ${g.top} on ${W}x${H}`);
    assert.ok(Math.abs(Math.hypot(g.glint.x - g.cx, g.glint.y - g.cy) - g.R) < 0.5);
    assert.ok(g.glint.y > 0 && g.glint.y < H);
  }
});

test('star chart: orbits stay on their ellipse, bodies move, everything stays on screen', () => {
  const c = chartLayout(7), o = c.orbits[0];
  const [x, y] = ellipsePoint(0, 0, 100, 40, 0, Math.PI / 2); assert.ok(Math.abs(x) < 1e-9 && Math.abs(y - 40) < 1e-9);
  const b = c.bodies[0]; assert.notEqual(orbitAngle(b, 0), orbitAngle(b, 10));
  assert.ok(c.bodies.every((q) => q.orbit < c.orbits.length) && o.rx > 0);
  assert.ok(c.blocks.every((k) => k.x >= 0 && k.x + k.w <= 1));
  assert.deepEqual(chartLayout(7).rays[3], chartLayout(7).rays[3]);
});

test('cloud-deck colour fades to black deep inside the planet; glint never switches off', () => {
  const lit = deckColour(0.8, 0), deep = deckColour(0.8, 1);
  assert.ok(lit[0] > deep[0] * 3);
  for (let t = 0; t < 60; t += 0.7) assert.ok(glint(t) > 0.4 && glint(t) < 1.1);
});
