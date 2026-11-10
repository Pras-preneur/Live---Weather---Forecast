/** Offline place index so search always works, even when the API or database is unreachable.
 *  States and union territories use approximate administrative-centre coordinates. */
import { CITIES } from './cities.js';

const S = (name, lat, lon, ut = false) => ({ name, lat, lon, type: ut ? 'union_territory' : 'state' });
export const STATES = [
  S('Andhra Pradesh', 15.91, 79.74), S('Arunachal Pradesh', 28.22, 94.73), S('Assam', 26.2, 92.94), S('Bihar', 25.1, 85.31),
  S('Chhattisgarh', 21.28, 81.87), S('Goa', 15.3, 74.12), S('Gujarat', 22.26, 71.19), S('Haryana', 29.06, 76.09),
  S('Himachal Pradesh', 31.1, 77.17), S('Jharkhand', 23.61, 85.28), S('Karnataka', 15.32, 75.71), S('Kerala', 10.85, 76.27),
  S('Madhya Pradesh', 22.97, 78.66), S('Maharashtra', 19.75, 75.71), S('Manipur', 24.66, 93.91), S('Meghalaya', 25.47, 91.37),
  S('Mizoram', 23.16, 92.94), S('Nagaland', 26.16, 94.56), S('Odisha', 20.95, 85.1), S('Punjab', 31.15, 75.34),
  S('Rajasthan', 27.02, 74.22), S('Sikkim', 27.53, 88.51), S('Tamil Nadu', 11.13, 78.66), S('Telangana', 18.11, 79.02),
  S('Tripura', 23.94, 91.99), S('Uttar Pradesh', 26.85, 80.91), S('Uttarakhand', 30.07, 79.02), S('West Bengal', 22.99, 87.85),
  S('Andaman and Nicobar Islands', 11.74, 92.66, true), S('Chandigarh', 30.73, 76.78, true), S('Dadra and Nagar Haveli and Daman and Diu', 20.4, 72.83, true),
  S('Delhi', 28.65, 77.23, true), S('Jammu and Kashmir', 33.78, 76.58, true), S('Ladakh', 34.15, 77.58, true),
  S('Lakshadweep', 10.57, 72.64, true), S('Puducherry', 11.94, 79.81, true),
];
const EXTRA = [
  ['Hyderabad', 'Telangana', 17.385, 78.487], ['Pune', 'Maharashtra', 18.52, 73.857], ['Ahmedabad', 'Gujarat', 23.023, 72.572],
  ['Surat', 'Gujarat', 21.17, 72.831], ['Lucknow', 'Uttar Pradesh', 26.847, 80.947], ['Patna', 'Bihar', 25.594, 85.138],
  ['Bhopal', 'Madhya Pradesh', 23.26, 77.413], ['Visakhapatnam', 'Andhra Pradesh', 17.687, 83.218], ['Bhubaneswar', 'Odisha', 20.296, 85.825],
  ['Thiruvananthapuram', 'Kerala', 8.524, 76.937], ['Chandigarh', 'Chandigarh', 30.733, 76.779], ['Srinagar', 'Jammu and Kashmir', 34.083, 74.797],
  ['Nagpur', 'Maharashtra', 21.146, 79.088], ['Indore', 'Madhya Pradesh', 22.72, 75.857], ['Coimbatore', 'Tamil Nadu', 11.017, 76.956],
  ['Puri', 'Odisha', 19.813, 85.831], ['Dehradun', 'Uttarakhand', 30.316, 78.032], ['Ranchi', 'Jharkhand', 23.344, 85.31],
  ['Raipur', 'Chhattisgarh', 21.251, 81.63], ['Panaji', 'Goa', 15.49, 73.828], ['Imphal', 'Manipur', 24.817, 93.937],
  ['Gangtok', 'Sikkim', 27.339, 88.612], ['Port Blair', 'Andaman and Nicobar Islands', 11.623, 92.726], ['Varanasi', 'Uttar Pradesh', 25.317, 82.973],
  ['Amritsar', 'Punjab', 31.634, 74.872], ['Madurai', 'Tamil Nadu', 9.925, 78.12], ['Mangaluru', 'Karnataka', 12.914, 74.856],
].map(([name, stateName, lat, lon]) => ({ name, stateName, lat, lon, type: 'city' }));

export const PLACES = [
  ...STATES,
  ...CITIES.map((c) => ({ name: c.name, stateName: c.state, lat: c.lat, lon: c.lon, type: 'city' })),
  ...EXTRA,
].filter((p, i, a) => a.findIndex((x) => x.name === p.name && x.type === p.type) === i)
  .filter((p) => p.type !== 'city' || !STATES.some((s) => s.name === p.name));   // Delhi and Chandigarh are listed once, as UTs

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Prefix matches first, then substring matches; states before cities; max `limit`. */
export function searchLocal(q, limit = 8) {
  const n = norm(q.trim());
  if (n.length < 2) return [];
  const rank = { state: 0, union_territory: 0, city: 1 };
  return PLACES.map((p) => ({ p, k: norm(p.name) })).filter((x) => x.k.includes(n))
    .sort((a, b) => (a.k.startsWith(n) ? 0 : 1) - (b.k.startsWith(n) ? 0 : 1) || rank[a.p.type] - rank[b.p.type] || a.k.localeCompare(b.k))
    .slice(0, limit).map((x) => x.p);
}
