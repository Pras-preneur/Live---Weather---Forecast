import { post, get } from './api.js';

/** Risk analysis for a picked place. Uses the location code when we have one, else the raw point. */
export function analyze(place, signal) {
  const body = place.code ? { locationCode: place.code } : { lat: Number(place.lat.toFixed(4)), lon: Number(place.lon.toFixed(4)) };
  return post('/analyze', body, { signal }).then((r) => r.data);
}
export const modelInfo = () => get('/analyze/model-info').then((r) => r.data);

/** Plain-language explanation. Slow (LLM), so it is only requested when the user asks. */
export function explain(place, language, signal) {
  const where = place.code ? { locationCode: place.code } : { lat: Number(place.lat.toFixed(4)), lon: Number(place.lon.toFixed(4)) };
  return post('/analyze/explain', { ...where, language }, { signal }).then((r) => r.data);
}
