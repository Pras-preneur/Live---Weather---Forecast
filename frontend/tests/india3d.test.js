import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTerrain, heightAtWorld, toWorld, fromWorld, elevation, landColour, rasterRings, BOUNDS, WORLD_HALF_X } from '../src/map/terrain.js';
import { cameraPose, viewProj, project, rayFromPixel, pickSurface, frameDistance } from '../src/map/camera.js';

const T = buildTerrain(192);
const px = (lon, lat) => { const x = Math.floor(((lon - BOUNDS.lon0) / (BOUNDS.lon1 - BOUNDS.lon0)) * T.w), y = Math.floor(((BOUNDS.lat1 - lat) / (BOUNDS.lat1 - BOUNDS.lat0)) * T.h); return y * T.w + x; };

test('world <-> lon/lat conversion round-trips and the map fits [-1,1] vertically', () => {
  const [x, y] = toWorld(78.9, 20.6), [lo, la] = fromWorld(x, y);
  assert.ok(Math.abs(lo - 78.9) < 1e-9 && Math.abs(la - 20.6) < 1e-9);
  assert.ok(Math.abs(toWorld(BOUNDS.lon1, BOUNDS.lat1)[1] - 1) < 1e-9);
  assert.ok(Math.abs(toWorld(BOUNDS.lon1, 0)[0] - WORLD_HALF_X) < 1e-9);
});

test('India is land, the Arabian Sea and the Bay of Bengal are sea', () => {
  assert.equal(T.india[px(77.2, 28.6)], 1);       // Delhi
  assert.equal(T.india[px(77.6, 13.0)], 1);       // Bengaluru
  assert.equal(T.india[px(68.5, 15)], 0);         // Arabian Sea
  assert.equal(T.india[px(88, 14)], 0);           // Bay of Bengal
  assert.equal(T.height[px(68.5, 15)], 0);
  assert.equal(T.height[px(88, 14)], 0);
});

test('terrain has the right shape: Himalaya far above the Gangetic plain, ghats above the coast', () => {
  assert.ok(elevation(86.9, 28.0) > 0.85);
  assert.ok(elevation(80, 26.5) < 0.12);
  assert.ok(elevation(76.4, 10.8) > elevation(75.2, 10.0) - 0.02 && elevation(76.4, 10.8) > 0.25);
  assert.ok(elevation(88, 34) > 0.3);               // Tibetan plateau side
  assert.ok(heightAtWorld(T, ...toWorld(86.9, 28)) > heightAtWorld(T, ...toWorld(80, 26.5)) * 3);
});

test('colours: snow on the high Himalaya, sand in the Thar, forest on the ghats, all channels in range', () => {
  const snow = landColour(86.9, 28, 0.95, 0.5), thar = landColour(71, 26.5, 0.05, 0.5), ghats = landColour(76.4, 10.6, 0.3, 0.5);
  assert.ok(snow[0] > 200 && snow[2] > 200);
  assert.ok(thar[0] > thar[2] + 60);
  assert.ok(ghats[1] > ghats[0] && ghats[1] > ghats[2]);
  for (const t of [T.alb, T.nor, T.aux]) assert.equal(t.length, T.w * T.h * 4);
});

test('rasteriser fills a square exactly once (even-odd)', () => {
  const m = rasterRings([[[70, 10], [80, 10], [80, 20], [70, 20]]], 100, 100), n = m.reduce((a, b) => a + b, 0);
  const expected = (10 / (BOUNDS.lon1 - BOUNDS.lon0)) * 100 * (10 / (BOUNDS.lat1 - BOUNDS.lat0)) * 100;
  assert.ok(Math.abs(n - expected) < 25);
});

test('camera: the target projects to the middle of the screen and picking returns to the same pixel', () => {
  const pose = cameraPose({ yaw: 0.2, pitch: 0.86, dist: 3, target: [0.1, 0.05, 0] }), W = 600, H = 500, asp = W / H;
  const c = project(pose, asp, W, H, [0.1, 0.05, 0]); assert.ok(Math.abs(c[0] - 300) < 1e-6 && Math.abs(c[1] - 250) < 1e-6);
  const north = project(pose, asp, W, H, [0.1, 0.5, 0]); assert.ok(north[1] < c[1], 'north is up the screen');
  const east = project(pose, asp, W, H, [0.5, 0.05, 0]); assert.ok(east[0] > c[0], 'east is to the right');
  const hit = pickSurface(rayFromPixel(pose, asp, W, H, 410, 180), () => 0);
  assert.ok(hit && Math.abs(hit[2]) < 1e-3);
  const back = project(pose, asp, W, H, hit); assert.ok(Math.abs(back[0] - 410) < 0.5 && Math.abs(back[1] - 180) < 0.5);
  assert.equal(viewProj(pose, asp).length, 16);
});

test('picking respects terrain height and misses off the map', () => {
  const pose = cameraPose({ yaw: 0, pitch: 0.8, dist: 3 }), ray = rayFromPixel(pose, 1, 400, 400, 200, 200);
  const flat = pickSurface(ray, () => 0), hill = pickSurface(ray, () => 0.05);
  assert.ok(hill[2] > 0.049 && hill[1] > flat[1] - 0.2);
  assert.equal(pickSurface(rayFromPixel(pose, 1, 400, 400, 200, 0), () => 0, { extentY: 0.01 }), null);
  assert.ok(frameDistance(0.6) > frameDistance(1.5));
});
