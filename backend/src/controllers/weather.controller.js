import Location from '../models/Location.js';
import WeatherRecord from '../models/WeatherRecord.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/http.js';
import logger from '../utils/logger.js';
import cache from '../services/cache.service.js';
import { getForecast, getOverview } from '../services/weather.service.js';

/** Slim: just the current conditions (and where they came from). */
export const current = asyncHandler(async (req, res) => {
  const { lat, lon } = req.query;
  const d = await getForecast(lat, lon);
  const { current: now, location, source, fetchedAt, cached, stale } = d;
  ok(res, { location, current: now, source, fetchedAt, cached, stale });
});

export const forecast = asyncHandler(async (req, res) => {
  const { lat, lon, days = 7 } = req.query;
  ok(res, await getForecast(lat, lon, { days }));
});

/** Best-effort: keep daily forecasts so Phase 5 has history to learn from. Never blocks or fails the request. */
async function persistDaily(loc, data) {
  if (data.stale || data.cached) return;
  try {
    const ops = data.daily.map((d) => ({
      updateOne: {
        filter: { locationCode: loc.code, date: new Date(`${d.date}T00:00:00+05:30`), source: 'open-meteo', kind: 'forecast', resolution: 'daily' },
        update: { $set: {
          location: loc._id, point: loc.point, fetchedAt: new Date(), isSynthetic: false,
          metrics: { tempMaxC: d.tempMaxC, tempMinC: d.tempMinC, apparentTempMaxC: d.apparentTempMaxC, precipitationMm: d.precipitationMm, precipitationProbability: d.precipitationProbabilityPct, windSpeedKmh: d.windSpeedMaxKmh, windGustKmh: d.windGustMaxKmh, weatherCode: d.weatherCode },
        } },
        upsert: true,
      },
    }));
    if (ops.length) await WeatherRecord.bulkWrite(ops, { ordered: false });
  } catch (err) {
    logger.warn(`Could not store forecast for ${loc.code}: ${err.message}`);
  }
}

export const byLocation = asyncHandler(async (req, res) => {
  const loc = await Location.findOne({ code: req.params.code, isActive: true }).select('code name type point stateCode').lean();
  if (!loc) throw ApiError.notFound('Location not found');
  const [lon, lat] = loc.point.coordinates;
  const data = await getForecast(lat, lon, { days: req.query.days || 7 });
  persistDaily(loc, data);
  ok(res, { ...data, place: { code: loc.code, name: loc.name, type: loc.type, stateCode: loc.stateCode } });
});

/** Current weather at every state/UT capital in one provider call: powers the map layers. */
export const overview = asyncHandler(async (_req, res) => {
  const key = 'weather:overview-points';
  const points = await cache.wrap(key, 3600, async () => {
    const rows = await Location.find({ type: { $in: ['state', 'union_territory'] }, isActive: true }).select('code name point').sort({ code: 1 }).lean();
    return rows.map((r) => ({ code: r.code, name: r.name, lat: r.point.coordinates[1], lon: r.point.coordinates[0] }));
  });
  if (!points.length) throw ApiError.notFound('No locations seeded yet. Run the seed first.');
  ok(res, await getOverview(points));
});
