/**
 * Weather via Open-Meteo (free, no API key). Responses are normalised to one
 * stable shape so the provider can change without touching the frontend or ML.
 * Cached per ~1 km cell; if the provider is down we serve the last good copy
 * (flagged `stale: true`) instead of failing.
 */
import cache from './cache.service.js';
import { ApiError } from '../utils/apiResponse.js';
import logger from '../utils/logger.js';

const intEnv = (k, d) => { const n = Number.parseInt(process.env[k] ?? '', 10); return Number.isFinite(n) && n > 0 ? n : d; };
/** Read at call time (env.js loads .env before the server starts; this also keeps the service testable). */
export const weatherConfig = () => ({
  baseUrl: (process.env.OPEN_METEO_BASE_URL || 'https://api.open-meteo.com/v1').replace(/\/+$/, ''),
  cacheTtlSeconds: intEnv('WEATHER_CACHE_TTL_SECONDS', 600),
  staleTtlSeconds: intEnv('WEATHER_STALE_TTL_SECONDS', 6 * 3600),
  timeoutMs: intEnv('WEATHER_TIMEOUT_MS', 8000),
  rateLimitPerMin: intEnv('WEATHER_RATE_LIMIT_PER_MIN', 60),
});

// WMO weather interpretation codes -> short text + an icon key the UI maps to a symbol.
const WMO = {
  0: ['Clear sky', 'clear'], 1: ['Mainly clear', 'clear'], 2: ['Partly cloudy', 'partly'], 3: ['Overcast', 'cloud'],
  45: ['Fog', 'fog'], 48: ['Rime fog', 'fog'],
  51: ['Light drizzle', 'drizzle'], 53: ['Drizzle', 'drizzle'], 55: ['Dense drizzle', 'drizzle'], 56: ['Freezing drizzle', 'drizzle'], 57: ['Freezing drizzle', 'drizzle'],
  61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'], 66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'],
  71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
  80: ['Light showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Violent showers', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Heavy snow showers', 'snow'],
  95: ['Thunderstorm', 'storm'], 96: ['Thunderstorm with hail', 'storm'], 99: ['Severe thunderstorm with hail', 'storm'],
};
export const describeCode = (code) => {
  const [summary, icon] = WMO[code] || ['Unknown', 'cloud'];
  return { summary, icon };
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const cellKey = (lat, lon) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

export const CURRENT_VARS = ['temperature_2m', 'relative_humidity_2m', 'apparent_temperature', 'precipitation', 'weather_code', 'cloud_cover', 'pressure_msl', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'];
const HOURLY_VARS = ['temperature_2m', 'precipitation_probability', 'precipitation', 'weather_code'];
const DAILY_VARS = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'apparent_temperature_max', 'precipitation_sum', 'precipitation_probability_max', 'wind_speed_10m_max', 'wind_gusts_10m_max'];

export function normalizeCurrent(c = {}) {
  const { summary, icon } = describeCode(c.weather_code);
  return {
    time: c.time || null,
    temperatureC: num(c.temperature_2m), apparentTemperatureC: num(c.apparent_temperature), humidityPct: num(c.relative_humidity_2m),
    precipitationMm: num(c.precipitation), cloudCoverPct: num(c.cloud_cover), pressureHpa: num(c.pressure_msl),
    windSpeedKmh: num(c.wind_speed_10m), windGustKmh: num(c.wind_gusts_10m), windDirectionDeg: num(c.wind_direction_10m),
    weatherCode: c.weather_code ?? null, summary, icon,
  };
}

export function normalizeDaily(d = {}) {
  return (d.time || []).map((date, i) => {
    const { summary, icon } = describeCode(d.weather_code?.[i]);
    return {
      date, summary, icon, weatherCode: d.weather_code?.[i] ?? null,
      tempMaxC: num(d.temperature_2m_max?.[i]), tempMinC: num(d.temperature_2m_min?.[i]), apparentTempMaxC: num(d.apparent_temperature_max?.[i]),
      precipitationMm: num(d.precipitation_sum?.[i]), precipitationProbabilityPct: num(d.precipitation_probability_max?.[i]),
      windSpeedMaxKmh: num(d.wind_speed_10m_max?.[i]), windGustMaxKmh: num(d.wind_gusts_10m_max?.[i]),
    };
  });
}

/** Next `hours` hours from the current time (provider times are local, so compare as strings). */
export function normalizeHourly(h = {}, fromTime, hours = 48) {
  const times = h.time || [];
  let start = fromTime ? times.findIndex((t) => t >= fromTime.slice(0, 13)) : 0;
  if (start < 0) start = 0;
  return times.slice(start, start + hours).map((time, k) => {
    const i = start + k;
    return { time, temperatureC: num(h.temperature_2m?.[i]), precipitationMm: num(h.precipitation?.[i]), precipitationProbabilityPct: num(h.precipitation_probability?.[i]), weatherCode: h.weather_code?.[i] ?? null };
  });
}

/**
 * Simple threshold advisories derived from the forecast. These are NOT official IMD
 * warnings (those use departure-from-normal and regional criteria); they only flag
 * conditions worth preparing for. Rain bands follow IMD's 24-hour categories.
 */
export function deriveAlerts(daily = []) {
  const out = [];
  for (const d of daily.slice(0, 5)) {
    const when = d.date;
    if (d.tempMaxC >= 45) out.push({ hazard: 'heatwave', level: 'Severe', date: when, message: `Extreme heat: up to ${d.tempMaxC}°C` });
    else if (d.tempMaxC >= 40) out.push({ hazard: 'heatwave', level: 'High', date: when, message: `Very hot: up to ${d.tempMaxC}°C` });
    const r = d.precipitationMm;
    if (r >= 204.5) out.push({ hazard: 'heavy_rainfall', level: 'Severe', date: when, message: `Extremely heavy rain possible (${r} mm in 24 h)` });
    else if (r >= 115.6) out.push({ hazard: 'heavy_rainfall', level: 'High', date: when, message: `Very heavy rain possible (${r} mm in 24 h)` });
    else if (r >= 64.5) out.push({ hazard: 'heavy_rainfall', level: 'Moderate', date: when, message: `Heavy rain possible (${r} mm in 24 h)` });
    if (d.windGustMaxKmh >= 90) out.push({ hazard: 'cyclone', level: 'High', date: when, message: `Damaging wind gusts up to ${d.windGustMaxKmh} km/h` });
    else if (d.windGustMaxKmh >= 60) out.push({ hazard: 'cyclone', level: 'Moderate', date: when, message: `Strong wind gusts up to ${d.windGustMaxKmh} km/h` });
  }
  return out;
}

async function getJson(url, { fetchImpl = fetch, timeoutMs = weatherConfig().timeoutMs } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

const upstreamError = (err) =>
  new ApiError(502, 'WEATHER_UPSTREAM_ERROR', err?.name === 'AbortError' ? 'The weather provider took too long to respond.' : 'The weather provider is unavailable right now. Please try again shortly.');

export function buildForecastUrl(points, days = 7) {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(4)).join(','), longitude: points.map((p) => p.lon.toFixed(4)).join(','),
    current: CURRENT_VARS.join(','), hourly: HOURLY_VARS.join(','), daily: DAILY_VARS.join(','),
    timezone: 'Asia/Kolkata', forecast_days: String(days), wind_speed_unit: 'kmh',
  });
  return `${weatherConfig().baseUrl}/forecast?${q}`;
}

function shape(raw, fetchedAt) {
  const current = normalizeCurrent({ ...raw.current, time: raw.current?.time });
  const daily = normalizeDaily(raw.daily);
  return {
    location: { lat: raw.latitude, lon: raw.longitude, elevationM: num(raw.elevation), timezone: raw.timezone },
    current, daily, hourly: normalizeHourly(raw.hourly, raw.current?.time), alerts: deriveAlerts(daily),
    source: 'open-meteo', fetchedAt, units: { temperature: '°C', precipitation: 'mm', wind: 'km/h', pressure: 'hPa' },
  };
}

/** Full forecast for one point. Returns { ...data, cached, stale }. */
export async function getForecast(lat, lon, { days = 7, fetchImpl } = {}) {
  const key = `weather:fc:${cellKey(lat, lon)}:${days}`;
  const fresh = cache.get(key);
  if (fresh) return { ...fresh, cached: true, stale: false };
  try {
    const raw = await getJson(buildForecastUrl([{ lat, lon }], days), { fetchImpl });
    if (!raw || raw.error || !raw.current) throw new Error('bad payload');
    const data = shape(raw, new Date().toISOString());
    cache.set(key, data, weatherConfig().cacheTtlSeconds);
    cache.set(`${key}:stale`, data, weatherConfig().staleTtlSeconds);
    return { ...data, cached: false, stale: false };
  } catch (err) {
    const stale = cache.get(`${key}:stale`);
    if (stale) {
      logger.warn(`Weather provider failed (${err.message}); serving stale data for ${cellKey(lat, lon)}`);
      return { ...stale, cached: true, stale: true };
    }
    logger.warn(`Weather provider failed: ${err.message}`);
    throw upstreamError(err);
  }
}

/** Current conditions for many points in ONE provider call (map layers). points: [{code,name,lat,lon}] */
export async function getOverview(points, { fetchImpl } = {}) {
  const key = `weather:ov:${points.length}`;
  const fresh = cache.get(key);
  if (fresh) return { ...fresh, cached: true, stale: false };
  try {
    const q = new URLSearchParams({
      latitude: points.map((p) => p.lat.toFixed(3)).join(','), longitude: points.map((p) => p.lon.toFixed(3)).join(','),
      current: CURRENT_VARS.join(','), timezone: 'Asia/Kolkata', wind_speed_unit: 'kmh',
    });
    let raw = await getJson(`${weatherConfig().baseUrl}/forecast?${q}`, { fetchImpl });
    if (!Array.isArray(raw)) raw = [raw];
    if (raw.length !== points.length) throw new Error('unexpected result count');
    const data = {
      places: points.map((p, i) => ({ code: p.code, name: p.name, lat: p.lat, lon: p.lon, ...normalizeCurrent(raw[i].current) })),
      source: 'open-meteo', fetchedAt: new Date().toISOString(),
    };
    cache.set(key, data, weatherConfig().cacheTtlSeconds);
    cache.set(`${key}:stale`, data, weatherConfig().staleTtlSeconds);
    return { ...data, cached: false, stale: false };
  } catch (err) {
    const stale = cache.get(`${key}:stale`);
    if (stale) return { ...stale, cached: true, stale: true };
    logger.warn(`Weather overview failed: ${err.message}`);
    throw upstreamError(err);
  }
}

/**
 * Rain over the last `days` days at a point (mm), from the provider's reanalysis/observations.
 * Used as the "antecedent rainfall" input to the risk models. Returns null on any failure so
 * the caller can proceed (the AI service then flags it as missing and lowers confidence).
 */
export async function getRecentRain(lat, lon, days = 30, { fetchImpl } = {}) {
  const key = `weather:rain${days}:${cellKey(lat, lon)}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  try {
    const q = new URLSearchParams({ latitude: lat.toFixed(3), longitude: lon.toFixed(3), daily: 'precipitation_sum', past_days: String(days), forecast_days: '1', timezone: 'Asia/Kolkata' });
    const raw = await getJson(`${weatherConfig().baseUrl}/forecast?${q}`, { fetchImpl });
    const vals = (raw?.daily?.precipitation_sum || []).slice(0, days).filter((v) => typeof v === 'number');
    if (vals.length < Math.min(20, days)) return null;
    const total = Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10;
    cache.set(key, total, 6 * 3600);
    return total;
  } catch (err) {
    logger.warn(`Recent rainfall unavailable: ${err.message}`);
    return null;
  }
}
