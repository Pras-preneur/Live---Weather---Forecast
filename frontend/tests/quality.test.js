import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGpu, pickTier, makeFpsMonitor, createQuality, TIERS, ORDER } from '../src/three/quality.js';

const big = { gpu: 'high', memory: 16, cores: 12, width: 2560, dpr: 1, maxTexture: 16384 };
test('classifyGpu: recognises strong, weak and software renderers', () => {
  assert.equal(classifyGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)', 16384), 'high');
  assert.equal(classifyGpu('Apple M2', 16384), 'high');
  assert.equal(classifyGpu('Mali-G57', 8192), 'low');
  assert.equal(classifyGpu('Adreno (TM) 506', 4096), 'low');
  assert.equal(classifyGpu('Google SwiftShader', 8192), 'low');
  assert.equal(classifyGpu('Intel(R) UHD Graphics 620', 16384), 'low');
  assert.equal(classifyGpu('', 0), 'none');
});
test('pickTier: only a capable desktop gets ultra (8K)', () => {
  assert.equal(pickTier(big), 'ultra');
  assert.equal(TIERS.ultra.texture, 8192);
  assert.equal(pickTier({ ...big, memory: 8, cores: 4 }), 'medium');
  assert.equal(pickTier({ ...big, width: 1280 }), 'high');            // 1280*1 < 1920 physical px
  assert.equal(pickTier({ ...big, width: 390, dpr: 3 }), 'medium');   // phones never exceed medium
  assert.equal(pickTier({ ...big, saveData: true }), 'low');
  assert.equal(pickTier({ ...big, effectiveType: '2g' }), 'low');
  assert.equal(pickTier({ ...big, effectiveType: '3g' }), 'medium');
  assert.equal(pickTier({ gpu: 'none' }), 'low');
  assert.equal(pickTier({ ...big, memory: 2 }), 'low');
});
test('tiers are strictly ordered by texture size', () => {
  const sizes = ORDER.map((t) => TIERS[t].texture);
  assert.deepEqual(sizes, [1024, 2048, 4096, 8192]);
  assert.ok(!TIERS.low.post && !TIERS.medium.post && TIERS.high.post);
});
test('fps monitor: trips after a full slow window, not on stalls or warm-up', () => {
  const m = makeFpsMonitor();
  let now = 0, tripped = 0;
  for (let i = 0; i < 400; i++) { now += 40; if (m(40, now)) tripped++; }   // 25 fps for 16 s
  assert.ok(tripped >= 3 && tripped <= 6, String(tripped));
  const ok = makeFpsMonitor(); now = 0; tripped = 0;
  for (let i = 0; i < 600; i++) { now += 16.7; if (ok(16.7, now)) tripped++; }
  assert.equal(tripped, 0);
  const stall = makeFpsMonitor(); now = 0;
  for (let i = 0; i < 200; i++) { now += 16.7; stall(16.7, now); }
  assert.equal(stall(5000, now + 5000), false);
});
test('controller: auto steps down one tier at a time, never up; manual Low/High lock', () => {
  const q = createQuality({ setting: 'auto', env: { ...big } });
  assert.equal(q.tier(), 'ultra');
  const seen = []; q.onChange((t) => seen.push(t));
  let now = 0;
  for (let i = 0; i < 1200; i++) { now += 40; q.report(40, now); }
  assert.deepEqual(seen.slice(0, 3), ['high', 'medium', 'low']);
  assert.equal(q.tier(), 'low');
  q.setSetting('high'); assert.equal(q.tier(), 'ultra');               // locked to the best this device offers
  for (let i = 0; i < 400; i++) { now += 40; q.report(40, now); }
  assert.equal(q.tier(), 'ultra');                                      // no auto step-down when locked
  q.setSetting('low'); assert.equal(q.tier(), 'low');
  q.setSetting('auto'); assert.equal(q.tier(), 'ultra');                // back to the detected tier
  const weak = createQuality({ setting: 'high', env: { gpu: 'low' } });
  assert.equal(weak.tier(), 'high');                                    // an explicit High is honoured, at least "high"
});
