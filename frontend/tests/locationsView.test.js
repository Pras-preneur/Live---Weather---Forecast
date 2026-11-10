import test from 'node:test'; import assert from 'node:assert/strict';
import { filterSort, topAlert, rain24 } from '../src/utils/locationsView.js';
const mk = (name, t, rain, level) => ({ city: { id: name.toLowerCase(), name, state: 'X' }, fc: { current: { temperatureC: t }, daily: [{ precipitationMm: rain }], alerts: level ? [{ level }] : [] } });
const items = [mk('Delhi', 40, 0, 'High'), mk('Kochi', 28, 60, 'Moderate'), mk('Leh', 5, 0), { city: { id: 'x', name: 'Pending' }, fc: null }];
test('topAlert / rain24', () => { assert.equal(topAlert(items[0].fc).level, 'High'); assert.equal(topAlert(items[2].fc), null); assert.equal(rain24(items[1].fc), 60); assert.equal(rain24(null), 0); });
test('search + filter', () => {
  assert.deepEqual(filterSort(items, { q: 'ko' }).map((i) => i.city.name), ['Kochi']);
  assert.deepEqual(filterSort(items, { filter: 'alerts' }).map((i) => i.city.name), ['Delhi', 'Kochi']);
  assert.deepEqual(filterSort(items, { filter: 'saved', saved: new Set(['leh']) }).map((i) => i.city.name), ['Leh']);
});
test('sorts, unloaded cities last', () => {
  assert.deepEqual(filterSort(items, { sort: 'temp' }).map((i) => i.city.name), ['Delhi', 'Kochi', 'Leh', 'Pending']);
  assert.deepEqual(filterSort(items, { sort: 'rain' }).map((i) => i.city.name)[0], 'Kochi');
  assert.deepEqual(filterSort(items, { sort: 'risk' }).map((i) => i.city.name).slice(0, 2), ['Delhi', 'Kochi']);
  assert.deepEqual(filterSort(items).map((i) => i.city.name), ['Delhi', 'Kochi', 'Leh', 'Pending']);
});
