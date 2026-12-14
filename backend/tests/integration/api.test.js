/**
 * End-to-end API tests against a throwaway database.
 *
 * Uses mongodb-memory-server by default (downloads a mongod binary on first
 * run). Set MONGODB_TEST_URI to use another server instead; a random
 * database name is used and dropped afterwards. Your real .env database is
 * never touched: MONGODB_URI / DB_NAME are overridden before config loads.
 */
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';

let api;
let mongod;
let mongoose;
let User;

const PASSWORD = 'monsoon2026';
const cookieFrom = (res) => (res.headers['set-cookie'] || []).find((c) => c.startsWith('wip_rt='))?.split(';')[0];

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DEV_RESET_LINK = 'true';
  process.env.LOG_LEVEL = 'error';
  process.env.JWT_SECRET = 'a'.repeat(64);
  process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
  process.env.ADMIN_EMAIL = '';
  let uri = process.env.MONGODB_TEST_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mongod = await MongoMemoryServer.create();
    uri = mongod.getUri();
  }
  process.env.MONGODB_URI = uri;
  process.env.DB_NAME = `wip_test_${Date.now()}`;

  mongoose = (await import('mongoose')).default;
  const { connectDB } = await import('../../src/config/db.js');
  ({ User } = await import('../../src/models/index.js'));
  await connectDB({ maxRetries: 1 });
  const { runSeed } = await import('../../src/seeds/seed.js');
  await runSeed();

  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../../src/app.js');
  api = supertest(createApp());
});

after(async () => {
  if (mongoose?.connection?.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  if (mongod) await mongod.stop();
});

async function register(email, name = 'Test User') {
  const res = await api.post('/api/v1/auth/register').send({ name, email, password: PASSWORD });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { token: res.body.data.accessToken, cookie: cookieFrom(res), user: res.body.data.user };
}
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

describe('health & docs', () => {
  test('GET /health reports connected database without secrets', async () => {
    const res = await api.get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.database.state, 'connected');
    assert.ok(!JSON.stringify(res.body).includes('mongodb://'));
  });
  test('OpenAPI spec is served', async () => {
    const res = await api.get('/api/v1/openapi.json');
    assert.equal(res.status, 200);
    assert.ok(res.body.paths['/checklists']);
  });
  test('unknown route -> 404 envelope', async () => {
    const res = await api.get('/api/v1/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });
});

describe('auth', () => {
  test('login remember=false sets a session cookie (no Expires); default persists', async () => {
    await api.post('/api/v1/auth/register').send({ name: 'Rem Ember', email: 'rem@example.com', password: 'goodpass1' });
    const short = await api.post('/api/v1/auth/login').send({ email: 'rem@example.com', password: 'goodpass1', remember: false });
    assert.equal(short.status, 200);
    const c1 = [].concat(short.headers['set-cookie']).find((c) => c.startsWith('wip_rt='));
    assert.ok(c1 && !/expires=/i.test(c1), c1);
    const long = await api.post('/api/v1/auth/login').send({ email: 'rem@example.com', password: 'goodpass1' });
    const c2 = [].concat(long.headers['set-cookie']).find((c) => c.startsWith('wip_rt='));
    assert.match(c2, /expires=/i);
  });

  test('register, duplicate, login, me', async () => {
    const { token, user } = await register('asha@example.com', 'Asha');
    assert.equal(user.role, 'user');
    assert.equal(user.passwordHash, undefined);

    const dup = await api.post('/api/v1/auth/register').send({ name: 'X', email: 'ASHA@example.com', password: PASSWORD });
    assert.equal(dup.status, 409);

    const bad = await api.post('/api/v1/auth/login').send({ email: 'asha@example.com', password: 'wrongpass1' });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, 'INVALID_CREDENTIALS');

    const me = await api.get('/api/v1/auth/me').set(bearer(token));
    assert.equal(me.status, 200);
    assert.equal(me.body.data.email, 'asha@example.com');
  });

  test('validation and NoSQL-injection attempts are rejected', async () => {
    const weak = await api.post('/api/v1/auth/register').send({ name: 'A', email: 'w@example.com', password: 'short' });
    assert.equal(weak.status, 400);
    assert.ok(weak.body.error.details.length);

    const inj = await api.post('/api/v1/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
    assert.equal(inj.status, 400);

    const role = await api.post('/api/v1/auth/register').send({ name: 'A', email: 'r@example.com', password: PASSWORD, role: 'admin' });
    assert.equal(role.status, 400, 'cannot self-assign admin');
  });

  test('refresh rotates; reusing an old refresh token revokes all sessions', async () => {
    const { token, cookie } = await register('ravi@example.com', 'Ravi');

    const r1 = await api.post('/api/v1/auth/refresh').set('Cookie', cookie);
    assert.equal(r1.status, 200);
    const cookie2 = cookieFrom(r1);
    assert.ok(cookie2 && cookie2 !== cookie);

    const reuse = await api.post('/api/v1/auth/refresh').set('Cookie', cookie);
    assert.equal(reuse.status, 401);
    assert.equal(reuse.body.error.code, 'REFRESH_REUSE');

    // tokenVersion bumped: both the original access token and the rotated refresh token are dead
    assert.equal((await api.get('/api/v1/auth/me').set(bearer(token))).status, 401);
    assert.equal((await api.post('/api/v1/auth/refresh').set('Cookie', cookie2)).status, 401);
  });

  test('logout invalidates that refresh token', async () => {
    const { cookie } = await register('meera@example.com', 'Meera');
    assert.equal((await api.post('/api/v1/auth/logout').set('Cookie', cookie)).status, 200);
    const again = await api.post('/api/v1/auth/refresh').set('Cookie', cookie);
    assert.equal(again.status, 401);
  });

  test('forgot + reset password (dev mode returns the link)', async () => {
    await register('kiran@example.com', 'Kiran');
    const unknown = await api.post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.body.data.devResetToken, undefined);

    const f = await api.post('/api/v1/auth/forgot-password').send({ email: 'kiran@example.com' });
    const token = f.body.data.devResetToken;
    assert.match(token, /^[a-f0-9]{64}$/);

    const reset = await api.post('/api/v1/auth/reset-password').send({ token, password: 'newMonsoon99' });
    assert.equal(reset.status, 200);
    assert.equal((await api.post('/api/v1/auth/reset-password').send({ token, password: 'another99x' })).status, 400, 'single use');
    assert.equal((await api.post('/api/v1/auth/login').send({ email: 'kiran@example.com', password: 'newMonsoon99' })).status, 200);
  });

  test('profile update and saved locations', async () => {
    const { token } = await register('neha@example.com', 'Neha');
    const loc = (await api.get('/api/v1/locations/search?q=Wayanad')).body.data[0];

    const upd = await api.patch('/api/v1/auth/me').set(bearer(token)).send({ profile: { homeLocation: loc.id, preferredLanguage: 'hi' } });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.data.profile.homeLocation.name, 'Wayanad');

    const save = await api.post('/api/v1/auth/me/saved-locations').set(bearer(token)).send({ locationId: loc.id, label: 'Home' });
    assert.equal(save.status, 201);
    assert.equal(save.body.data.length, 1);
    const del = await api.delete(`/api/v1/auth/me/saved-locations/${loc.id}`).set(bearer(token));
    assert.equal(del.body.data.length, 0);
  });
});

describe('locations', () => {
  test('states list has 28 states + 8 UTs', async () => {
    const res = await api.get('/api/v1/locations/states');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 36);
  });
  test('districts of a state, filters and pagination', async () => {
    const d = await api.get('/api/v1/locations/states/KA/districts');
    assert.ok(d.body.data.some((x) => x.name === 'Kodagu'));
    const p = await api.get('/api/v1/locations?type=district&hazard=cyclone&limit=5&page=1');
    assert.equal(p.body.data.length, 5);
    assert.ok(p.body.meta.total > 5);
    assert.ok(p.body.data.every((x) => x.hazardTags.includes('cyclone')));
  });
  test('search ranks prefix matches and handles regex characters safely', async () => {
    const s = await api.get('/api/v1/locations/search?q=beng');
    assert.equal(s.body.data[0].name, 'Bengaluru Urban');
    const weird = await api.get('/api/v1/locations/search?q=.*(');
    assert.equal(weird.status, 200);
    assert.equal(weird.body.data.length, 0);
  });
  test('nearest district via 2dsphere', async () => {
    const n = await api.get('/api/v1/locations/nearest?lat=12.97&lon=77.6');
    assert.equal(n.status, 200);
    assert.equal(n.body.data[0].name, 'Bengaluru Urban');
    assert.ok(n.body.data[0].distanceKm < 5);
    const far = await api.get('/api/v1/locations/nearest?lat=51.5&lon=-0.12&maxKm=100');
    assert.equal(far.status, 404);
  });
  test('get by code includes parent state', async () => {
    const r = await api.get('/api/v1/locations/IN-KL-wayanad');
    assert.equal(r.body.data.state.code, 'IN-KL');
  });
});

describe('checklists', () => {
  test('risk-prioritized groups', async () => {
    const r = await api.get('/api/v1/checklists?risk=landslide:Severe,flood:Moderate');
    assert.equal(r.status, 200);
    assert.equal(r.body.data.length, 6);
    assert.equal(r.body.data[0].hazard, 'landslide');
    assert.equal(r.body.data[0].urgency, 'act_now');
    assert.equal(r.body.data[1].hazard, 'flood');
    assert.equal((await api.get('/api/v1/checklists?risk=flood:Extreme')).status, 400);
  });
  test('by hazard / phase and export', async () => {
    const h = await api.get('/api/v1/checklists/cyclone');
    assert.deepEqual(h.body.data.checklists.map((c) => c.phase), ['before', 'during', 'after']);
    const one = await api.get('/api/v1/checklists/heatwave/during');
    assert.equal(one.body.data.items[0].priority, 'critical');
    const md = await api.get('/api/v1/checklists/flood/export?format=md');
    assert.match(md.headers['content-type'], /text\/markdown/);
    assert.match(md.headers['content-disposition'], /flood-checklist\.md/);
    assert.match(md.text, /Advisory information only/);
  });
});

describe('progress', () => {
  test('guests cannot save progress', async () => {
    assert.equal((await api.get('/api/v1/progress')).status, 401);
  });
  test('toggle items, bulk set, summary score, activity', async () => {
    const { token } = await register('priya@example.com', 'Priya');
    const cl = (await api.get('/api/v1/checklists/flood/before')).body.data;
    const [first, second] = cl.items;

    const t1 = await api.put(`/api/v1/progress/${cl._id}/items/${first.key}`).set(bearer(token)).send({ completed: true });
    assert.equal(t1.status, 200);
    assert.deepEqual(t1.body.data.completedItemKeys, [first.key]);
    // idempotent
    const t2 = await api.put(`/api/v1/progress/${cl._id}/items/${first.key}`).set(bearer(token)).send({ completed: true });
    assert.equal(t2.body.data.completedItemKeys.length, 1);

    const unknown = await api.put(`/api/v1/progress/${cl._id}/items/nope`).set(bearer(token)).send({ completed: true });
    assert.equal(unknown.status, 404);

    const all = await api.put(`/api/v1/progress/${cl._id}`).set(bearer(token)).send({ completedItemKeys: cl.items.map((i) => i.key) });
    assert.equal(all.body.data.percentComplete, 100);

    const off = await api.put(`/api/v1/progress/${cl._id}/items/${second.key}`).set(bearer(token)).send({ completed: false });
    assert.ok(off.body.data.percentComplete < 100);

    const s = await api.get('/api/v1/progress/summary?hazards=flood').set(bearer(token));
    assert.equal(s.status, 200);
    assert.ok(s.body.data.score > 0 && s.body.data.score < 100);
    assert.deepEqual(s.body.data.hazards, ['flood']);

    const act = await api.get('/api/v1/progress/activity').set(bearer(token));
    assert.ok(act.body.data.some((a) => a.type === 'checklist_complete'));
  });
});

describe('resources', () => {
  test('verified only by default; unverified on request; state filter', async () => {
    const def = await api.get('/api/v1/resources?limit=100');
    assert.ok(def.body.data.every((r) => r.verified));
    const all = await api.get('/api/v1/resources?includeUnverified=true&limit=100');
    assert.ok(all.body.data.length > def.body.data.length);
    const kl = await api.get('/api/v1/resources?state=KL&includeUnverified=true&limit=100');
    assert.ok(kl.body.data.some((r) => r.slug === 'ksdma'));
    assert.ok(!kl.body.data.some((r) => r.slug === 'osdma'));
    const cats = await api.get('/api/v1/resources/categories');
    assert.equal(cats.body.data.length, 6);
  });
});

describe('admin', () => {
  let admin;
  let userToken;
  let userId;

  before(async () => {
    const u = await register('user1@example.com', 'User One');
    userToken = u.token;
    userId = u.user._id;
    await register('boss@example.com', 'Boss');
    await User.updateOne({ email: 'boss@example.com' }, { role: 'admin' });
    admin = (await api.post('/api/v1/auth/login').send({ email: 'boss@example.com', password: PASSWORD })).body.data.accessToken;
  });

  test('non-admins get 403', async () => {
    assert.equal((await api.get('/api/v1/admin/stats').set(bearer(userToken))).status, 403);
    assert.equal((await api.get('/api/v1/admin/stats')).status, 401);
  });

  test('checklist CRUD bumps version, audits, and refreshes public cache', async () => {
    const list = await api.get('/api/v1/admin/checklists?hazard=drought&phase=after').set(bearer(admin));
    const c = list.body.data[0];

    const dup = await api.post('/api/v1/admin/checklists').set(bearer(admin)).send({ hazard: 'drought', phase: 'after', title: 'Duplicate' });
    assert.equal(dup.status, 409);

    const add = await api.post(`/api/v1/admin/checklists/${c._id}/items`).set(bearer(admin)).send({ text: 'Check borewell water quality', priority: 'high' });
    assert.equal(add.status, 201);
    assert.equal(add.body.data.version, c.version + 1);
    const newKey = add.body.data.items.at(-1).key;

    const pub = await api.get('/api/v1/checklists/drought/after');
    assert.ok(pub.body.data.items.some((i) => i.key === newKey), 'public cache invalidated');

    const edit = await api.patch(`/api/v1/admin/checklists/${c._id}/items/${newKey}`).set(bearer(admin)).send({ priority: 'critical' });
    assert.equal(edit.body.data.items.find((i) => i.key === newKey).priority, 'critical');

    const rm = await api.delete(`/api/v1/admin/checklists/${c._id}/items/${newKey}`).set(bearer(admin));
    assert.equal(rm.body.data.version, c.version + 3);

    const logs = await api.get(`/api/v1/admin/audit-logs?entityType=Checklist&entityId=${c._id}`).set(bearer(admin));
    assert.equal(logs.body.data.length, 3);
    assert.equal(logs.body.data[0].actorEmail, 'boss@example.com');
    assert.ok(logs.body.data[0].before && logs.body.data[0].after);
  });

  test('resource create starts pending; verify; URL change resets verification', async () => {
    const c = await api.post('/api/v1/admin/resources').set(bearer(admin)).send({
      title: 'Test SDMA', category: 'state_sdma', scope: 'state', stateCode: 'MH', url: 'https://example.gov.in',
    });
    assert.equal(c.status, 201);
    assert.equal(c.body.data.verificationStatus, 'pending');
    assert.equal(c.body.data.stateCode, 'IN-MH');

    const v = await api.post(`/api/v1/admin/resources/${c.body.data._id}/verify`).set(bearer(admin)).send({ status: 'verified', note: 'Checked' });
    assert.equal(v.body.data.verified, true);
    assert.equal(v.body.data.verifiedBy, 'boss@example.com');

    const u = await api.patch(`/api/v1/admin/resources/${c.body.data._id}`).set(bearer(admin)).send({ url: 'https://other.gov.in' });
    assert.equal(u.body.data.verified, false);
    assert.equal(u.body.data.verificationStatus, 'pending');
  });

  test('user & role management with safety rails', async () => {
    const me = (await api.get('/api/v1/auth/me').set(bearer(admin))).body.data;
    assert.equal((await api.patch(`/api/v1/admin/users/${me._id}/role`).set(bearer(admin)).send({ role: 'user' })).status, 400);

    const promote = await api.patch(`/api/v1/admin/users/${userId}/role`).set(bearer(admin)).send({ role: 'admin' });
    assert.equal(promote.body.data.role, 'admin');
    // role change revokes old tokens so the new role is picked up on re-login
    assert.equal((await api.get('/api/v1/auth/me').set(bearer(userToken))).status, 401);

    const off = await api.patch(`/api/v1/admin/users/${userId}/status`).set(bearer(admin)).send({ isActive: false });
    assert.equal(off.body.data.isActive, false);
    const login = await api.post('/api/v1/auth/login').send({ email: 'user1@example.com', password: PASSWORD });
    assert.equal(login.status, 403);

    const users = await api.get('/api/v1/admin/users?q=example.com&limit=2').set(bearer(admin));
    assert.equal(users.body.data.length, 2);
    assert.ok(users.body.meta.total >= 2);
  });

  test('stats', async () => {
    const s = await api.get('/api/v1/admin/stats').set(bearer(admin));
    assert.equal(s.status, 200);
    assert.equal(s.body.data.checklists.active, 18);
    assert.ok(s.body.data.locations.district > 100);
  });
});

describe('weather (provider stubbed)', () => {
  const realFetch = globalThis.fetch;
  const body = (lat, lon) => ({
    latitude: lat, longitude: lon, elevation: 10, timezone: 'Asia/Kolkata',
    current: { time: '2026-11-09T15:00', temperature_2m: 30, weather_code: 1 },
    hourly: { time: ['2026-11-09T15:00'], temperature_2m: [30], precipitation: [0], precipitation_probability: [5], weather_code: [1] },
    daily: { time: ['2026-11-09'], weather_code: [1], temperature_2m_max: [41], temperature_2m_min: [25], apparent_temperature_max: [44], precipitation_sum: [0], precipitation_probability_max: [5], wind_speed_10m_max: [10], wind_gusts_10m_max: [20] },
  });
  let down = false;
  before(async () => {
    const { default: cache } = await import('../../src/services/cache.service.js');
    cache.clear();
    globalThis.fetch = async (url, init) => {
      if (!String(url).includes('open-meteo')) return realFetch(url, init);
      if (down) throw new Error('provider down');
      const u = new URL(url);
      const lats = u.searchParams.get('latitude').split(','), lons = u.searchParams.get('longitude').split(',');
      const rows = lats.map((la, i) => body(+la, +lons[i]));
      return { ok: true, json: async () => (rows.length === 1 ? rows[0] : rows) };
    };
  });
  after(() => { globalThis.fetch = realFetch; });

  test('current + forecast for a coordinate', async () => {
    const c = await api.get('/api/v1/weather/current?lat=12.97&lon=77.59');
    assert.equal(c.status, 200);
    assert.equal(c.body.data.current.temperatureC, 30);
    assert.equal(c.body.data.source, 'open-meteo');
    const f = await api.get('/api/v1/weather/forecast?lat=12.97&lon=77.59&days=3');
    assert.equal(f.status, 200);
    assert.ok(f.body.data.alerts.some((a) => a.hazard === 'heatwave'));
  });

  test('validation errors', async () => {
    assert.equal((await api.get('/api/v1/weather/current?lat=200&lon=77')).status, 400);
    assert.equal((await api.get('/api/v1/weather/current')).status, 400);
    assert.equal((await api.get('/api/v1/weather/location/..%2Fx')).status, 400);
  });

  test('by location code stores forecast records, unknown code is 404', async () => {
    const r = await api.get('/api/v1/weather/location/IN-KA');
    assert.equal(r.status, 200);
    assert.equal(r.body.data.place.code, 'IN-KA');
    await new Promise((res) => setTimeout(res, 300));
    const WeatherRecord = (await import('../../src/models/WeatherRecord.js')).default;
    assert.ok((await WeatherRecord.countDocuments({ locationCode: 'IN-KA' })) >= 1);
    assert.equal((await api.get('/api/v1/weather/location/IN-ZZ')).status, 404);
  });

  test('overview covers every state and UT in one call', async () => {
    const r = await api.get('/api/v1/weather/overview');
    assert.equal(r.status, 200);
    assert.equal(r.body.data.places.length, 36);
    assert.ok(r.body.data.places.every((p) => p.code && Number.isFinite(p.lat)));
  });

  test('provider outage with nothing cached gives 502 with the standard envelope', async () => {
    down = true;
    const r = await api.get('/api/v1/weather/current?lat=28.6&lon=77.2');
    down = false;
    assert.equal(r.status, 502);
    assert.equal(r.body.error.code, 'WEATHER_UPSTREAM_ERROR');
  });
});

describe('analyze (weather provider + AI service stubbed)', () => {
  const realFetch = globalThis.fetch;
  let aiBody; let aiDown = false; let aiCalls = 0;
  const wx = (lat, lon) => ({
    latitude: lat, longitude: lon, elevation: 10, timezone: 'Asia/Kolkata',
    current: { time: '2026-11-09T15:00', temperature_2m: 30, weather_code: 1, pressure_msl: 1008, relative_humidity_2m: 70 },
    hourly: { time: ['2026-11-09T15:00'], temperature_2m: [30], precipitation: [0], precipitation_probability: [5], weather_code: [1] },
    daily: { time: ['2026-11-09'], weather_code: [1], temperature_2m_max: [33], temperature_2m_min: [24], apparent_temperature_max: [35], precipitation_sum: [60], precipitation_probability_max: [80], wind_speed_10m_max: [10], wind_gusts_10m_max: [20], precipitation_sum_dummy: [0] },
  });
  before(async () => {
    const { default: cache } = await import('../../src/services/cache.service.js');
    cache.clear();
    process.env.AI_SERVICE_URL = 'http://ai.test';
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.startsWith('http://ai.test')) {
        aiCalls++;
        if (aiDown) throw new Error('ECONNREFUSED');
        if (u.endsWith('/model-info')) return { ok: true, status: 200, json: async () => ({ version: '1.0.0', algorithm: 'sklearn', trainedAt: '2026-11-09T10:00:00Z', trainedOn: 'synthetic', hazards: ['flood', 'heatwave'], features: ['a'], metrics: { flood: { macroF1: 0.8 } }, caveat: 'synthetic' }) };
        aiBody = JSON.parse(init.body);
        return { ok: true, status: 200, json: async () => ({ overall: { level: 'Moderate', hazard: 'flood', score: 0.4 }, hazards: [{ hazard: 'flood', level: 'Moderate', score: 0.4, confidence: 'High', factors: [], notes: [] }], riskParam: 'flood:Moderate,heatwave:Low', model: { trainedOn: 'synthetic' } }) };
      }
      if (!u.includes('open-meteo')) return realFetch(url, init);
      const q = new URL(u).searchParams;
      if (q.get('past_days')) return { ok: true, json: async () => ({ daily: { precipitation_sum: Array.from({ length: 31 }, () => 3) } }) };
      return { ok: true, json: async () => wx(+q.get('latitude').split(',')[0], +q.get('longitude').split(',')[0]) };
    };
  });
  after(() => { globalThis.fetch = realFetch; });

  test('by location code: sends traits + forecast + 30-day rain, returns analysis and checklist link', async () => {
    const r = await api.post('/api/v1/analyze').send({ locationCode: 'IN-KA' });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.analysis.overall.hazard, 'flood');
    assert.equal(aiBody.location.code, 'IN-KA'); assert.equal(aiBody.precip30dMm, 90); assert.ok(aiBody.weather.daily.length >= 1);
    assert.match(r.body.data.checklistsPath, /risk=flood%3AModerate%2Cheatwave%3ALow/);
    const lists = await api.get(r.body.data.checklistsPath);
    assert.equal(lists.status, 200); assert.equal(lists.body.data[0].hazard, 'flood');
  });

  test('second call is served from cache without calling the AI service again', async () => {
    const before = aiCalls;
    const r = await api.post('/api/v1/analyze').send({ locationCode: 'IN-KA' });
    assert.equal(r.body.data.cached, true); assert.equal(aiCalls, before);
  });

  test('raw point borrows traits of the nearest district', async () => {
    const r = await api.post('/api/v1/analyze').send({ lat: 12.97, lon: 77.59 });
    assert.equal(r.status, 200); assert.equal(r.body.data.location.type, 'point'); assert.ok(r.body.data.location.name?.startsWith('Near '));
  });

  test('validation and unknown location', async () => {
    assert.equal((await api.post('/api/v1/analyze').send({})).status, 400);
    assert.equal((await api.post('/api/v1/analyze').send({ locationCode: 'IN-ZZ' })).status, 404);
  });

  test('explain: facts go to the AI service, result returned and cached', async () => {
    let seenBody; const f = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith('/api/v1/explain')) { aiCalls++; seenBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ summary: 's', whatThisMeans: ['m'], whatToDo: ['d'], source: 'template', fallbackReason: 'no_api_key', disclaimer: 'x' }) }; }
      return f(url, init);
    };
    const r = await api.post('/api/v1/analyze/explain').send({ locationCode: 'IN-KA', language: 'hi' });
    assert.equal(r.status, 200); assert.equal(r.body.data.source, 'template'); assert.equal(seenBody.language, 'hi'); assert.equal(seenBody.analysis.overall.hazard, 'flood');
    assert.equal(JSON.stringify(seenBody).includes('features'), false);
    const before = aiCalls;
    const r2 = await api.post('/api/v1/analyze/explain').send({ locationCode: 'IN-KA', language: 'hi' });
    assert.equal(r2.body.data.cached, true); assert.equal(aiCalls, before);
    assert.equal((await api.post('/api/v1/analyze/explain').send({ locationCode: 'IN-KA', language: 'fr' })).status, 400);
    globalThis.fetch = f;
  });

  test('AI service down gives 503 with a helpful message', async () => {
    aiDown = true;
    const r = await api.post('/api/v1/analyze').send({ locationCode: 'IN-TN' });
    aiDown = false;
    assert.equal(r.status, 503); assert.equal(r.body.error.code, 'AI_SERVICE_UNAVAILABLE');
  });

  test('model info is returned and recorded in modelmetadatas', async () => {
    const r = await api.get('/api/v1/analyze/model-info');
    assert.equal(r.status, 200); assert.equal(r.body.data.trainedOn, 'synthetic');
    await new Promise((res) => setTimeout(res, 300));
    const MM = (await import('../../src/models/ModelMetadata.js')).default;
    const docs = await MM.find({ modelName: /_risk$/ }).lean();
    assert.equal(docs.length, 2); assert.ok(docs.every((d) => d.dataMode === 'synthetic'));
  });
});
