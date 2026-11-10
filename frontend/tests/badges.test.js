import test from 'node:test'; import assert from 'node:assert/strict';
import { badgesFrom } from '../src/utils/badges.js';
const earned = (b) => b.filter((x) => x.earned).map((x) => x.id);
test('nothing earned for an empty summary', () => { assert.deepEqual(earned(badgesFrom({ score: 0, completedItems: 0, byHazard: [], checklists: [] })), []); assert.deepEqual(earned(badgesFrom(null)), []); });
test('thresholds', () => {
  const sum = { score: 60, completedItems: 5, byHazard: [{ percent: 100 }, { percent: 40 }], checklists: [{ percentComplete: 100 }] };
  assert.deepEqual(earned(badgesFrom(sum, { savedCount: 1, hasHome: true })), ['first-step', 'halfway', 'list-finisher', 'explorer', 'home-base']);
  assert.ok(earned(badgesFrom({ ...sum, score: 80, byHazard: [{ percent: 100 }] })).includes('hazard-ready'));
  assert.equal(badgesFrom(sum).length, 7);
});
