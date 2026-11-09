/** Talks to the Python AI service. All outbound details (URL, token, timeout) live here. */
import { ApiError } from '../utils/apiResponse.js';
import logger from '../utils/logger.js';

const intEnv = (k, d) => { const n = Number.parseInt(process.env[k] ?? '', 10); return Number.isFinite(n) && n > 0 ? n : d; };
export const aiConfig = () => ({
  url: (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, ''),
  timeoutMs: intEnv('AI_SERVICE_TIMEOUT_MS', 15000),
  token: process.env.AI_SERVICE_TOKEN || '',
});

async function callAi(path, { method = 'GET', body, fetchImpl = fetch, timeoutMs } = {}) {
  const cfg = aiConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || cfg.timeoutMs);
  try {
    const res = await fetchImpl(`${cfg.url}${path}`, {
      method, signal: ctrl.signal,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cfg.token ? { 'X-Service-Token': cfg.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 503) throw new ApiError(503, 'AI_SERVICE_UNAVAILABLE', 'The risk model is still starting up. Please try again in a moment.');
    if (res.status === 401) { logger.error('AI service rejected our token (check AI_SERVICE_TOKEN on both services)'); throw new ApiError(502, 'AI_SERVICE_ERROR', 'The risk service could not be reached securely.'); }
    if (!res.ok) { logger.warn(`AI service returned ${res.status}`); throw new ApiError(502, 'AI_SERVICE_ERROR', 'The risk service could not analyse this request.'); }
    return await res.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logger.warn(`AI service call failed: ${err.name === 'AbortError' ? 'timeout' : err.message}`);
    throw new ApiError(503, 'AI_SERVICE_UNAVAILABLE', 'The risk analysis service is unavailable right now. Weather and checklists still work.');
  } finally {
    clearTimeout(timer);
  }
}

export const requestAnalysis = (payload, opts) => callAi('/api/v1/analyze', { method: 'POST', body: payload, ...opts });
/** Ask the AI service to explain an analysis in plain language (Nemotron, with a template fallback). */
export const requestExplanation = (payload, opts) =>
  callAi('/api/v1/explain', { method: 'POST', body: payload, timeoutMs: intEnv('AI_EXPLAIN_TIMEOUT_MS', 30000), ...opts });

/** Only vetted analysis facts go to the writer: never client-supplied text. */
export function buildExplainPayload(data, language = 'en') {
  const a = data.analysis;
  return {
    place: data.location?.name || null,
    language,
    analysis: { overall: { level: a.overall.level, hazard: a.overall.hazard }, validFor: a.validFor, hazards: a.hazards.map((h) => ({ hazard: h.hazard, level: h.level, confidence: h.confidence, factors: (h.factors || []).map((f) => ({ label: f.label, value: f.value, unit: f.unit })), notes: h.notes || [] })) },
    alerts: (data.weather?.alerts || []).slice(0, 6),
    current: data.weather?.current ? { temperatureC: data.weather.current.temperatureC, summary: data.weather.current.summary } : null,
  };
}

export const fetchModelInfo = (opts) => callAi('/api/v1/model-info', opts);

/** The AI request body for a location + forecast. */
export function buildAnalysisPayload({ location, forecast, recentRainMm }) {
  return {
    location: { code: location.code, name: location.name, lat: location.lat, lon: location.lon, isCoastal: !!location.isCoastal, isHilly: !!location.isHilly, hazardTags: location.hazardTags || [] },
    weather: { current: forecast.current, daily: forecast.daily },
    ...(recentRainMm != null ? { precip30dMm: recentRainMm } : {}),
  };
}
