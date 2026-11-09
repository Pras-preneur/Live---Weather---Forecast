import { test } from 'node:test';
import assert from 'node:assert/strict';

// Importing a model compiles its schema, so a bad schema definition throws here (no database needed).
const names = ['User', 'Location', 'Checklist', 'UserProgress', 'Resource', 'WeatherRecord', 'ActivityLog', 'AuditLog', 'ModelMetadata'];

for (const n of names) {
  test(`model ${n} compiles`, async () => {
    const m = (await import(`../../src/models/${n}.js`)).default;
    assert.equal(m.modelName, n);
  });
}

test('GeoJSON point is a real sub-schema with required coordinates', async () => {
  const Location = (await import('../../src/models/Location.js')).default;
  const doc = new Location({ code: 'IN-XX', name: 'X', slug: 'x', type: 'state', point: { type: 'Point', coordinates: [77.5, 12.9] } });
  assert.equal(doc.validateSync(), undefined);
  const bad = new Location({ code: 'IN-XX', name: 'X', slug: 'x', type: 'state', point: { type: 'Point', coordinates: [500, 12.9] } });
  assert.ok(bad.validateSync()?.errors['point.coordinates']);
  const missing = new Location({ code: 'IN-XX', name: 'X', slug: 'x', type: 'state' });
  assert.ok(missing.validateSync()?.errors.point);
});
