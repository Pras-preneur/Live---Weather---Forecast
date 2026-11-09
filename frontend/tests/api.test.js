import test from 'node:test';
import assert from 'node:assert/strict';
import { request, setAccessToken, ApiError, qs, setAuthLostHandler } from '../src/services/api.js';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('qs skips empty values', () => { assert.equal(qs({ a: 1, b: '', c: undefined, d: 'x y' }), '?a=1&d=x+y'); assert.equal(qs({}), ''); });

test('unwraps envelope and sends bearer token', async () => {
  let seen;
  globalThis.fetch = async (url, init) => { seen = { url, init }; return json(200, { success: true, data: [1], meta: { total: 1 } }); };
  setAccessToken('tok');
  const r = await request('/locations');
  assert.deepEqual(r.data, [1]);
  assert.equal(seen.init.headers.Authorization, 'Bearer tok');
  assert.equal(seen.init.credentials, 'include');
  setAccessToken(null);
});

test('maps error envelope to ApiError', async () => {
  globalThis.fetch = async () => json(400, { success: false, error: { code: 'BAD_REQUEST', message: 'Nope', details: [{ path: 'email' }] } });
  await assert.rejects(request('/x'), (e) => e instanceof ApiError && e.code === 'BAD_REQUEST' && e.status === 400 && e.details.length === 1);
});

test('network failure gives friendly error', async () => {
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(request('/x'), (e) => e.code === 'NETWORK' && /reach the server|offline/i.test(e.message));
});

test('401 triggers one refresh and a retry; concurrent 401s share the refresh', async () => {
  let refreshes = 0, calls = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/auth/refresh')) { refreshes++; await new Promise((r) => setTimeout(r, 10)); return json(200, { success: true, data: { accessToken: 'new' } }); }
    calls++;
    return init.headers.Authorization === 'Bearer new' ? json(200, { success: true, data: 'ok' }) : json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'x' } });
  };
  setAccessToken('old');
  const [a, b] = await Promise.all([request('/progress'), request('/progress/summary')]);
  assert.equal(a.data, 'ok'); assert.equal(b.data, 'ok'); assert.equal(refreshes, 1); assert.equal(calls, 4);
});

test('failed refresh calls auth-lost handler', async () => {
  let lost = 0; setAuthLostHandler(() => lost++);
  globalThis.fetch = async (url) => (String(url).endsWith('/auth/refresh') ? json(401, { success: false, error: { message: 'no' } }) : json(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'x' } }));
  setAccessToken('old');
  await assert.rejects(request('/progress'), (e) => e.status === 401);
  assert.equal(lost, 1);
});
