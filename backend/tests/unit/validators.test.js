import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as auth from '../../src/validators/auth.validators.js';
import * as ck from '../../src/validators/checklist.validators.js';
import * as rs from '../../src/validators/resource.validators.js';
import * as loc from '../../src/validators/location.validators.js';
import * as prog from '../../src/validators/progress.validators.js';

test('register: normalises email, enforces password rules, rejects extra fields', () => {
  const okRes = auth.register.body.safeParse({ name: ' Asha ', email: ' Asha@Example.COM ', password: 'monsoon2026' });
  assert.ok(okRes.success);
  assert.equal(okRes.data.email, 'asha@example.com');
  assert.equal(okRes.data.name, 'Asha');
  assert.equal(auth.register.body.safeParse({ name: 'A', email: 'a@b.co', password: 'short1' }).success, false);
  assert.equal(auth.register.body.safeParse({ name: 'A', email: 'a@b.co', password: 'allletters' }).success, false);
  assert.equal(auth.register.body.safeParse({ name: 'A', email: 'a@b.co', password: 'monsoon2026', role: 'admin' }).success, false, 'cannot self-assign role');
});

test('risk query param parses and rejects bad values', () => {
  const r = ck.list.query.safeParse({ risk: 'flood:high, heatwave:Moderate' });
  assert.ok(r.success);
  assert.deepEqual(r.data.risk, [{ hazard: 'flood', level: 'High' }, { hazard: 'heatwave', level: 'Moderate' }]);
  assert.equal(ck.list.query.safeParse({ risk: 'tsunami:High' }).success, false);
  assert.equal(ck.list.query.safeParse({ risk: 'flood:Extreme' }).success, false);
});

test('admin checklist create: defaults and item key format', () => {
  const r = ck.create.body.safeParse({ hazard: 'flood', phase: 'before', title: 'Flood: Before', items: [{ text: 'Keep a torch ready' }] });
  assert.ok(r.success);
  assert.equal(r.data.items[0].priority, 'medium');
  assert.equal(ck.create.body.safeParse({ hazard: 'flood', phase: 'before', title: 'X Y Z', items: [{ key: 'Bad Key!', text: 'abc' }] }).success, false);
});

test('resource create: https only, state scope needs stateCode, needs url or phone', () => {
  assert.ok(rs.create.body.safeParse({ title: 'IMD', category: 'forecast_warning', url: 'https://mausam.imd.gov.in' }).success);
  assert.equal(rs.create.body.safeParse({ title: 'IMD', category: 'forecast_warning', url: 'http://mausam.imd.gov.in' }).success, false);
  assert.equal(rs.create.body.safeParse({ title: 'SDMA', category: 'state_sdma', scope: 'state', url: 'https://x.gov.in' }).success, false);
  assert.equal(rs.create.body.safeParse({ title: 'Nothing', category: 'health' }).success, false);
  const upd = rs.update.body.safeParse({ title: 'New title' });
  assert.ok(upd.success);
  assert.deepEqual(Object.keys(upd.data), ['title'], 'update does not inject defaults');
});

test('location and progress queries coerce numbers and hazard lists', () => {
  const n = loc.nearest.query.safeParse({ lat: '12.97', lon: '77.59' });
  assert.ok(n.success);
  assert.equal(n.data.lat, 12.97);
  assert.equal(loc.nearest.query.safeParse({ lat: '120', lon: '77' }).success, false);
  const s = prog.summaryQuery.query.safeParse({ hazards: 'flood, heatwave' });
  assert.deepEqual(s.data.hazards, ['flood', 'heatwave']);
  assert.equal(prog.summaryQuery.query.safeParse({ hazards: 'flood,volcano' }).success, false);
});
