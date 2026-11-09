import Location from '../models/Location.js';
import ModelMetadata from '../models/ModelMetadata.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/http.js';
import logger from '../utils/logger.js';
import cache from '../services/cache.service.js';
import { getForecast, getRecentRain } from '../services/weather.service.js';
import { buildAnalysisPayload, buildExplainPayload, fetchModelInfo, requestAnalysis, requestExplanation } from '../services/analysis.service.js';

const NEAREST_KM = 150;

async function resolveLocation({ locationCode, lat, lon }) {
  if (locationCode) {
    const l = await Location.findOne({ code: locationCode, isActive: true }).lean();
    if (!l) throw ApiError.notFound('Location not found');
    return { code: l.code, name: l.name, type: l.type, lat: l.point.coordinates[1], lon: l.point.coordinates[0], isCoastal: l.isCoastal, isHilly: l.isHilly, hazardTags: l.hazardTags };
  }
  // A raw point: borrow the static traits (coastal / hilly / hazard tags) of the nearest district, if there is one close by.
  const [near] = await Location.aggregate([
    { $geoNear: { near: { type: 'Point', coordinates: [lon, lat] }, distanceField: 'd', maxDistance: NEAREST_KM * 1000, spherical: true, query: { isActive: true, type: 'district' } } },
    { $limit: 1 },
  ]);
  return { code: near?.code ?? null, name: near ? `Near ${near.name}` : null, type: 'point', lat, lon, isCoastal: !!near?.isCoastal, isHilly: !!near?.isHilly, hazardTags: near?.hazardTags || [], nearestDistanceKm: near ? Math.round(near.d / 100) / 10 : null };
}

async function runAnalysis(body) {
  const location = await resolveLocation(body);
  const key = `analysis:${location.lat.toFixed(2)},${location.lon.toFixed(2)}:${location.code || '-'}`;
  const hit = cache.get(key);
  if (hit) return { ...hit, cached: true, _key: key };

  const [forecast, recentRainMm] = await Promise.all([getForecast(location.lat, location.lon), getRecentRain(location.lat, location.lon, 30)]);
  const analysis = await requestAnalysis(buildAnalysisPayload({ location, forecast, recentRainMm }));
  const data = {
    location,
    weather: { current: forecast.current, fetchedAt: forecast.fetchedAt, stale: forecast.stale, alerts: forecast.alerts },
    analysis,
    checklistsPath: `/api/v1/checklists?risk=${encodeURIComponent(analysis.riskParam)}`,
  };
  cache.set(key, data, Number(process.env.ANALYSIS_CACHE_TTL_SECONDS) || 600);
  return { ...data, cached: false, _key: key };
}

/** POST /analyze  { locationCode } | { lat, lon }  ->  forecast + per-hazard ML risk + checklist link. */
export const analyze = asyncHandler(async (req, res) => {
  const { _key, ...data } = await runAnalysis(req.body);
  ok(res, data);
});

/**
 * POST /analyze/explain  { locationCode | lat+lon, language: 'en' | 'hi' }
 * Plain-language explanation of the analysis. The facts come from OUR analysis, never from the client.
 */
export const explain = asyncHandler(async (req, res) => {
  const { language = 'en', ...where } = req.body;
  const data = await runAnalysis(where);
  const ekey = `explain:${data._key}:${language}`;
  const hit = cache.get(ekey);
  if (hit) return ok(res, { ...hit, cached: true });
  const explanation = await requestExplanation(buildExplainPayload(data, language));
  cache.set(ekey, explanation, Number(process.env.EXPLAIN_CACHE_TTL_SECONDS) || 900);
  ok(res, { ...explanation, cached: false });
});

/** GET /analyze/model-info: the model card summary. Also records it in the modelmetadatas collection. */
export const modelInfo = asyncHandler(async (_req, res) => {
  const info = await cache.wrap('analysis:model-info', 300, () => fetchModelInfo());
  persistModelMetadata(info);
  ok(res, info);
});

async function persistModelMetadata(info) {
  try {
    const version = `${info.version}-${String(info.trainedAt).replace(/[-:]/g, '').slice(0, 13)}`;
    for (const hazard of info.hazards) {
      await ModelMetadata.updateOne(
        { modelName: `${hazard}_risk`, version },
        { $setOnInsert: { hazard, algorithm: info.algorithm, task: 'classification', dataMode: info.trainedOn === 'synthetic' ? 'synthetic' : 'real', dataSources: ['synthetic-simulator'], features: info.features, metrics: info.metrics?.[hazard] || {}, isActive: true, trainedAt: new Date(info.trainedAt), notes: info.caveat } },
        { upsert: true },
      );
    }
  } catch (err) {
    logger.warn(`Could not record model metadata: ${err.message}`);
  }
}
