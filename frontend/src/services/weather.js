import { get } from './api.js';

/** Current conditions, or null if the provider has nothing (the UI then degrades quietly). */
export async function currentWeather(lat, lon, signal) {
  try {
    return (await get('/weather/current', { lat: lat.toFixed(4), lon: lon.toFixed(4) }, { signal })).data;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}
export const forecast = (lat, lon, signal) => get('/weather/forecast', { lat: lat.toFixed(4), lon: lon.toFixed(4), days: 7 }, { signal }).then((r) => r.data);
export const overview = (signal) => get('/weather/overview', undefined, { signal }).then((r) => r.data);
