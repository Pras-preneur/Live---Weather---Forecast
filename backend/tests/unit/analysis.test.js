import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildAnalysisPayload, requestAnalysis, fetchModelInfo } from '../../src/services/analysis.service.js';
import { getRecentRain } from '../../src/services/weather.service.js';
import * as av from '../../src/validators/analyze.validators.js';
import cache from '../../src/services/cache.service.js';

beforeEach(() => { cache.clear(); delete process.env.AI_SERVICE_TOKEN; });
const resp = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('payload carries static traits, forecast and rainfall only when known', () => {
  const loc = { code: 'IN-KA', name: 'Karnataka', lat: 12.9, lon: 77.5, isCoastal: true, isHilly: undefined, hazardTags: ['flood'], secret: 'x' };
  const p = buildAnalysisPayload({ location: loc, forecast: { current: { temperatureC: 30 }, daily: [{ tempMaxC: 31 }], alerts: ['ignored'] }, recentRainMm: 120.5 });
  assert.equal(p.location.isHilly, false); assert.equal(p.location.secret, undefined); assert.equal(p.precip30dMm, 120.5); assert.equal(p.weather.alerts, undefined);
  assert.equal('precip30dMm' in buildAnalysisPayload({ location: loc, forecast: { current: {}, daily: [] }, recentRainMm: null }), false);
});

test('AI call: success, token header, and error mapping', async () => {
  let seen;
  process.env.AI_SERVICE_TOKEN = 'tok';
  const r = await requestAnalysis({ a: 1 }, { fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ hazards: [] }) }; } });
  assert.deepEqual(r, { hazards: [] });
  assert.equal(seen.init.headers['X-Service-Token'], 'tok'); assert.match(seen.url, /\/api\/v1\/analyze$/);
  await assert.rejects(requestAnalysis({}, { fetchImpl: resp(503, {}) }), (e) => e.status === 503 && e.code === 'AI_SERVICE_UNAVAILABLE');
  await assert.rejects(requestAnalysis({}, { fetchImpl: resp(401, {}) }), (e) => e.status === 502 && !/tok/.test(e.message));
  await assert.rejects(requestAnalysis({}, { fetchImpl: resp(422, {}) }), (e) => e.status === 502 && e.code === 'AI_SERVICE_ERROR');
  await assert.rejects(requestAnalysis({}, { fetchImpl: async () => { throw new TypeError('ECONNREFUSED'); } }), (e) => e.status === 503 && /still work/.test(e.message));
  await assert.rejects(fetchModelInfo({ fetchImpl: resp(503, {}) }), (e) => e.status === 503);
});

test('recent rainfall: sums 30 days, rejects short series, null on failure, cached', async () => {
  const days = (n, v) => ({ daily: { precipitation_sum: Array.from({ length: n }, () => v) } });
  let calls = 0;
  const f = (body) => async () => { calls++; return { ok: true, json: async () => body }; };
  assert.equal(await getRecentRain(10, 70, 30, { fetchImpl: f(days(31, 2)) }), 60);
  assert.equal(await getRecentRain(10, 70, 30, { fetchImpl: f(days(31, 9)) }), 60); assert.equal(calls, 1);
  assert.equal(await getRecentRain(11, 71, 30, { fetchImpl: f(days(5, 2)) }), null);
  assert.equal(await getRecentRain(12, 72, 30, { fetchImpl: async () => { throw new Error('down'); } }), null);
});

test('analyze body validation', () => {
  assert.ok(av.analyze.body.safeParse({ locationCode: 'IN-KA' }).success);
  assert.ok(av.analyze.body.safeParse({ lat: 12.9, lon: 77.5 }).success);
  assert.equal(av.analyze.body.safeParse({}).success, false);
  assert.equal(av.analyze.body.safeParse({ lat: 12 }).success, false);
  assert.equal(av.analyze.body.safeParse({ locationCode: 'IN-KA', lat: 1, lon: 2 }).success, false);
  assert.equal(av.analyze.body.safeParse({ locationCode: 'x;drop' }).success, false);
  assert.equal(av.analyze.body.safeParse({ locationCode: 'IN-KA', extra: 1 }).success, false);
});

test('explain payload contains only vetted analysis facts', async () => {
  const { buildExplainPayload } = await import('../../src/services/analysis.service.js');
  const data = {
    location: { name: 'Karnataka', code: 'IN-KA', secret: 's' },
    weather: { current: { temperatureC: 27, summary: 'Rain', humidityPct: 80 }, alerts: [{ hazard: 'flood', level: 'High', date: 'd', message: 'm' }] },
    analysis: { overall: { level: 'High', hazard: 'flood', score: 0.6 }, validFor: 'the next 5 days', hazards: [{ hazard: 'flood', level: 'High', score: 0.6, confidence: 'High', factors: [{ label: 'x', value: 1, unit: 'mm', impact: 0.4, feature: 'f' }], notes: [] }], inputs: { features: { secret: 1 } } },
  };
  const p = buildExplainPayload(data, 'hi');
  assert.equal(p.language, 'hi'); assert.equal(p.place, 'Karnataka'); assert.equal(p.analysis.inputs, undefined); assert.equal(p.analysis.hazards[0].factors[0].feature, undefined);
  assert.equal(p.current.humidityPct, undefined); assert.equal(JSON.stringify(p).includes('secret'), false);
});

test('explain validation', () => {
  assert.ok(av.explain.body.safeParse({ locationCode: 'IN-KA', language: 'hi' }).success);
  assert.equal(av.explain.body.safeParse({ locationCode: 'IN-KA', language: 'fr' }).success, false);
  assert.equal(av.explain.body.safeParse({ language: 'en' }).success, false);
});
