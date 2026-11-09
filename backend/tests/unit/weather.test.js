import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { describeCode, normalizeCurrent, normalizeDaily, normalizeHourly, deriveAlerts, buildForecastUrl, getForecast, getOverview } from '../../src/services/weather.service.js';
import * as wv from '../../src/validators/weather.validators.js';
import cache from '../../src/services/cache.service.js';

const raw = (over = {}) => ({
  latitude: 12.97, longitude: 77.59, elevation: 920, timezone: 'Asia/Kolkata',
  current: { time: '2026-11-09T15:00', temperature_2m: 28.44, apparent_temperature: 30, relative_humidity_2m: 61, precipitation: 0, weather_code: 3, cloud_cover: 80, pressure_msl: 1011.2, wind_speed_10m: 12, wind_direction_10m: 90, wind_gusts_10m: 25 },
  hourly: { time: ['2026-11-09T14:00', '2026-11-09T15:00', '2026-11-09T16:00'], temperature_2m: [27, 28, 29], precipitation: [0, 0, 1.2], precipitation_probability: [10, 20, 60], weather_code: [3, 3, 61] },
  daily: { time: ['2026-11-09', '2026-11-10'], weather_code: [3, 65], temperature_2m_max: [31, 46], temperature_2m_min: [21, 25], apparent_temperature_max: [33, 50], precipitation_sum: [0, 120], precipitation_probability_max: [20, 90], wind_speed_10m_max: [15, 40], wind_gusts_10m_max: [30, 95] },
  ...over,
});
const okFetch = (body, counter) => async () => { if (counter) counter.n++; return { ok: true, json: async () => body }; };
const failFetch = async () => { throw new Error('boom'); };

beforeEach(() => cache.clear());

test('weather code text and icons, unknown code is safe', () => {
  assert.deepEqual(describeCode(65), { summary: 'Heavy rain', icon: 'rain' });
  assert.equal(describeCode(999).summary, 'Unknown');
  assert.equal(describeCode(undefined).icon, 'cloud');
});

test('normalizeCurrent rounds and tolerates missing values', () => {
  const c = normalizeCurrent(raw().current);
  assert.equal(c.temperatureC, 28.4); assert.equal(c.summary, 'Overcast');
  const e = normalizeCurrent({});
  assert.equal(e.temperatureC, null); assert.equal(e.summary, 'Unknown');
});

test('normalizeDaily / normalizeHourly', () => {
  const d = normalizeDaily(raw().daily); assert.equal(d.length, 2); assert.equal(d[1].precipitationMm, 120); assert.equal(d[1].icon, 'rain');
  const h = normalizeHourly(raw().hourly, '2026-11-09T15:00', 48);
  assert.equal(h[0].time, '2026-11-09T15:00'); assert.equal(h.length, 2);
});

test('deriveAlerts uses documented thresholds', () => {
  const a = deriveAlerts(normalizeDaily(raw().daily));
  const kinds = a.map((x) => `${x.hazard}:${x.level}`);
  assert.ok(kinds.includes('heatwave:Severe')); assert.ok(kinds.includes('heavy_rainfall:High')); assert.ok(kinds.includes('cyclone:High'));
  assert.deepEqual(deriveAlerts([{ date: 'd', tempMaxC: 39.9, precipitationMm: 64.4, windGustMaxKmh: 59 }]), []);
  assert.equal(deriveAlerts([{ date: 'd', precipitationMm: 64.5 }])[0].level, 'Moderate');
});

test('forecast URL carries coordinates, timezone and days', () => {
  const u = new URL(buildForecastUrl([{ lat: 12.97, lon: 77.59 }], 5));
  assert.equal(u.searchParams.get('latitude'), '12.9700'); assert.equal(u.searchParams.get('forecast_days'), '5'); assert.equal(u.searchParams.get('timezone'), 'Asia/Kolkata');
});

test('getForecast shapes data, caches, and reports cache hits', async () => {
  const counter = { n: 0 };
  const a = await getForecast(12.97, 77.59, { fetchImpl: okFetch(raw(), counter) });
  const b = await getForecast(12.971, 77.591, { fetchImpl: okFetch(raw(), counter) }); // same ~1 km cell
  assert.equal(counter.n, 1); assert.equal(a.cached, false); assert.equal(b.cached, true);
  assert.equal(a.source, 'open-meteo'); assert.ok(a.alerts.length > 0); assert.equal(a.location.timezone, 'Asia/Kolkata');
});

test('provider failure: stale copy served, otherwise a 502 ApiError', async () => {
  await assert.rejects(getForecast(20, 78, { fetchImpl: failFetch }), (e) => e.status === 502 && e.code === 'WEATHER_UPSTREAM_ERROR');
  await getForecast(21, 79, { fetchImpl: okFetch(raw()) });
  cache.del('weather:fc:21.00,79.00:7'); // fresh copy expired, stale copy remains
  const s = await getForecast(21, 79, { fetchImpl: failFetch });
  assert.equal(s.stale, true);
});

test('bad provider payload is treated as failure', async () => {
  await assert.rejects(getForecast(22, 80, { fetchImpl: okFetch({ error: true, reason: 'x' }) }), (e) => e.status === 502);
});

test('getOverview makes one call for many points and checks result count', async () => {
  const pts = [{ code: 'IN-KA', name: 'Karnataka', lat: 12.9, lon: 77.5 }, { code: 'IN-TN', name: 'Tamil Nadu', lat: 13, lon: 80.2 }];
  const counter = { n: 0 };
  const r = await getOverview(pts, { fetchImpl: okFetch([raw(), raw()], counter) });
  assert.equal(counter.n, 1); assert.equal(r.places.length, 2); assert.equal(r.places[1].code, 'IN-TN'); assert.equal(r.places[0].temperatureC, 28.4);
  cache.clear();
  await assert.rejects(getOverview(pts, { fetchImpl: okFetch([raw()]) }), (e) => e.status === 502);
});

test('validators', () => {
  assert.ok(wv.point.query.safeParse({ lat: '12.9', lon: '77.5' }).success);
  assert.equal(wv.point.query.safeParse({ lat: '95', lon: '77' }).success, false);
  assert.equal(wv.point.query.safeParse({ lat: 'x', lon: '77' }).success, false);
  assert.equal(wv.point.query.safeParse({ lat: 1, lon: 1, days: 30 }).success, false);
  assert.ok(wv.byCode.params.safeParse({ code: 'IN-KA-bengaluru-urban' }).success);
  assert.equal(wv.byCode.params.safeParse({ code: '../etc' }).success, false);
});
