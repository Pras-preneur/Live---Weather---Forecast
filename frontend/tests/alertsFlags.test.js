import test from 'node:test'; import assert from 'node:assert/strict';
import { flagsFromOverview } from '../src/utils/alertsFlags.js';
test('flags extremes, ignores normal and bad data, sorts by severity', () => {
  const f = flagsFromOverview([{ name: 'A', temperatureC: 29, precipitationMm: 0 }, { name: 'B', temperatureC: 46 }, { name: 'C', precipitationMm: 6 }, null, { name: 'D', temperatureC: null, windGustKmh: 70 }]);
  assert.deepEqual(f.map((x) => x.kind), ['heat', 'wind', 'rain']); assert.equal(f[0].level, 3); assert.match(f[0].text, /^B:/);
});
test('limit and empty', () => { assert.deepEqual(flagsFromOverview([]), []); assert.equal(flagsFromOverview(Array.from({ length: 20 }, (_, i) => ({ name: `P${i}`, temperatureC: 41 })), 5).length, 5); });
