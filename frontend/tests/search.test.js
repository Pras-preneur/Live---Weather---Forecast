import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLocal, PLACES, STATES } from '../src/data/places.js';

test('offline index covers all states and union territories', () => { assert.equal(STATES.length, 36); assert.ok(PLACES.length > 60); });
test('prefix matches rank first, states before cities', () => {
  const r = searchLocal('del'); assert.equal(r[0].name, 'Delhi'); assert.equal(r[0].type, 'union_territory');
  assert.ok(searchLocal('ra').length > 3);
});
test('accent- and case-insensitive; needs 2 letters', () => {
  assert.equal(searchLocal('MUMB')[0].name, 'Mumbai'); assert.deepEqual(searchLocal('m'), []); assert.deepEqual(searchLocal('  '), []);
});
test('every result has coordinates inside India\'s bounding box', () => {
  for (const p of PLACES) assert.ok(p.lat > 6 && p.lat < 37.5 && p.lon > 68 && p.lon < 98, p.name);
});
test('no match returns an empty list', () => assert.deepEqual(searchLocal('zzzqq'), []));
test('cities that are also states or UTs are not listed twice', () => assert.equal(searchLocal('delhi').length, 1));
