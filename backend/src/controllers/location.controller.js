import Location from '../models/Location.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler, escapeRegex, normalizeStateCode, paginationMeta, parsePagination } from '../utils/http.js';
import cache from '../services/cache.service.js';

const TTL = 60 * 60; // reference data: 1 hour
const TYPE_RANK = { country: 0, state: 1, union_territory: 1, district: 2 };

/** Public shape: flattens GeoJSON to lat/lon for the frontend. */
export function toLocationDTO(l, stateNames) {
  const [lon, lat] = l.point?.coordinates || [];
  return {
    id: String(l._id),
    code: l.code,
    name: l.name,
    nameHi: l.nameHi,
    type: l.type,
    stateCode: l.stateCode,
    stateName: l.type === 'district' ? stateNames?.get(l.stateCode) : undefined,
    parentCode: l.parentCode,
    lat,
    lon,
    pointKind: l.pointKind,
    hazardTags: l.hazardTags,
    isCoastal: l.isCoastal,
    isHilly: l.isHilly,
    bbox: l.bbox,
    ...(l.distanceKm !== undefined ? { distanceKm: l.distanceKm } : {}),
  };
}

const PROJECTION = '-__v -createdAt -updatedAt';

/** Map of state code -> name, cached. */
async function stateNameMap() {
  const rows = await cache.wrap('locations:state-names', TTL, () =>
    Location.find({ type: { $in: ['state', 'union_territory'] } }).select('code name').lean(),
  );
  return new Map(rows.map((r) => [r.code, r.name]));
}

export const list = asyncHandler(async (req, res) => {
  const { type, state, hazard, q, sort = 'name' } = req.query;
  const pg = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = { isActive: true, countryCode: 'IN' };
  if (type) filter.type = type;
  if (state) filter.stateCode = normalizeStateCode(state);
  if (hazard) filter.hazardTags = hazard;
  if (q) filter.name = new RegExp(escapeRegex(q), 'i');

  const sortSpec = sort === '-name' ? { name: -1 } : sort === 'type' ? { type: 1, name: 1 } : { name: 1 };
  const [rows, total, names] = await Promise.all([
    Location.find(filter).select(PROJECTION).sort(sortSpec).skip(pg.skip).limit(pg.limit).lean(),
    Location.countDocuments(filter),
    stateNameMap(),
  ]);
  ok(res, rows.map((l) => toLocationDTO(l, names)), paginationMeta(pg, total));
});

/** Typeahead: prefix matches first, then states before districts, then alphabetical. */
export const search = asyncHandler(async (req, res) => {
  const { q, type, limit = 10 } = req.query;
  const filter = { isActive: true, name: new RegExp(escapeRegex(q), 'i') };
  if (type) filter.type = type;

  const [rows, names] = await Promise.all([
    Location.find(filter).select(PROJECTION).limit(60).lean(),
    stateNameMap(),
  ]);
  const ql = q.toLowerCase();
  rows.sort((a, b) => {
    const pa = a.name.toLowerCase().startsWith(ql) ? 0 : 1;
    const pb = b.name.toLowerCase().startsWith(ql) ? 0 : 1;
    return pa - pb || TYPE_RANK[a.type] - TYPE_RANK[b.type] || a.name.localeCompare(b.name);
  });
  ok(res, rows.slice(0, limit).map((l) => toLocationDTO(l, names)));
});

/** Nearest locations to a coordinate (2dsphere $geoNear). Used by "Check my location". */
export const nearest = asyncHandler(async (req, res) => {
  const { lat, lon, type = 'district', maxKm = 300, limit = 5 } = req.query;
  const [rows, names] = await Promise.all([
    Location.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [lon, lat] },
          distanceField: 'distanceM',
          maxDistance: maxKm * 1000,
          spherical: true,
          query: { isActive: true, type },
        },
      },
      { $limit: limit },
      { $project: { __v: 0, createdAt: 0, updatedAt: 0 } },
    ]),
    stateNameMap(),
  ]);
  if (!rows.length) {
    throw ApiError.notFound(`No ${type} found within ${maxKm} km of this point. Coverage is currently India only.`);
  }
  ok(res, rows.map((l) => toLocationDTO({ ...l, distanceKm: Math.round(l.distanceM / 100) / 10 }, names)));
});

export const states = asyncHandler(async (_req, res) => {
  const rows = await cache.wrap('locations:states', TTL, () =>
    Location.find({ type: { $in: ['state', 'union_territory'] }, isActive: true }).select(PROJECTION).sort({ name: 1 }).lean(),
  );
  ok(res, rows.map((l) => toLocationDTO(l)));
});

export const districtsOfState = asyncHandler(async (req, res) => {
  const code = normalizeStateCode(req.params.code);
  const rows = await cache.wrap(`locations:districts:${code}`, TTL, async () => {
    if (!(await Location.exists({ code, type: { $in: ['state', 'union_territory'] } }))) return null;
    return Location.find({ stateCode: code, type: 'district', isActive: true }).select(PROJECTION).sort({ name: 1 }).lean();
  });
  if (!rows) throw ApiError.notFound(`State ${code} not found`);
  const names = await stateNameMap();
  ok(res, rows.map((l) => toLocationDTO(l, names)));
});

/** Single location by code. States include district count; districts include their state. */
export const getByCode = asyncHandler(async (req, res) => {
  const { code } = req.params; // e.g. IN-KA or IN-KA-bengaluru-urban (case-insensitive)
  const loc = await Location.findOne({ code: new RegExp(`^${escapeRegex(code)}$`, 'i') }).select(PROJECTION).lean();
  if (!loc) throw ApiError.notFound(`Location ${code} not found`);

  const names = await stateNameMap();
  const dto = toLocationDTO(loc, names);
  if (loc.type === 'state' || loc.type === 'union_territory') {
    dto.districtCount = await Location.countDocuments({ stateCode: loc.code, type: 'district', isActive: true });
  }
  if (loc.type === 'district') {
    const parent = await Location.findOne({ code: loc.stateCode }).select(PROJECTION).lean();
    dto.state = parent ? toLocationDTO(parent) : undefined;
  }
  ok(res, dto);
});
