import { get } from './api.js';

let statesCache = null;
let districtsCache = null;

/** All states/UTs and districts (small, seeded) – cached for the session. */
export async function loadAllLocations() {
  if (statesCache && districtsCache) return { states: statesCache, districts: districtsCache };
  const [s, u, d] = await Promise.all([get('/locations', { type: 'state', limit: 100 }), get('/locations', { type: 'union_territory', limit: 100 }), get('/locations', { type: 'district', limit: 100 })]);
  // districts may span several pages
  let districts = d.data;
  const pages = d.meta?.totalPages || 1;
  if (pages > 1) {
    const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => get('/locations', { type: 'district', limit: 100, page: i + 2 })));
    districts = districts.concat(...rest.map((r) => r.data));
  }
  statesCache = [...s.data, ...u.data].sort((a, b) => a.name.localeCompare(b.name));
  districtsCache = districts;
  return { states: statesCache, districts: districtsCache };
}

export const searchLocations = (q, signal) => get('/locations/search', { q }, { signal }).then((r) => r.data);
export const getLocation = (code) => get(`/locations/${encodeURIComponent(code)}`).then((r) => r.data);
export const nearestLocation = (lat, lon, type) => get('/locations/nearest', { lat, lon, type }).then((r) => r.data);
export const lat = (loc) => loc?.coordinates?.lat ?? loc?.lat;
export const lon = (loc) => loc?.coordinates?.lon ?? loc?.lon;
