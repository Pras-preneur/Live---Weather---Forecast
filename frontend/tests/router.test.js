import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, resolve, guard, ROUTES } from '../src/router.js';

test('parseHash', () => {
  assert.deepEqual(parseHash(''), { path: '/', query: {} });
  assert.deepEqual(parseHash('#/reset?token=abc'), { path: '/reset', query: { token: 'abc' } });
  assert.equal(parseHash('#resources').path, '/resources');
});
test('resolve unknown -> not found', () => { assert.equal(resolve('/nope').path, '*'); assert.equal(resolve('/map').path, '/map'); });
test('guards', () => {
  const user = { role: 'user' }, admin = { role: 'admin' };
  assert.equal(guard(resolve('/dashboard'), null), '/login');
  assert.equal(guard(resolve('/dashboard'), user), null);
  assert.equal(guard(resolve('/admin'), user), '/');
  assert.equal(guard(resolve('/admin'), null), '/login');
  assert.equal(guard(resolve('/admin'), admin), null);
  assert.equal(guard(resolve('/login'), user), '/');
  assert.equal(guard(resolve('/login'), null), null);
  assert.equal(guard(resolve('/resources'), null), null);
});
test('every route has a title and loader', () => { for (const r of ROUTES) { assert.ok(r.title); assert.equal(typeof r.load, 'function'); } });
