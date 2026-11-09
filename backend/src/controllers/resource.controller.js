import Resource from '../models/Resource.js';
import { RESOURCE_CATEGORIES } from '../models/constants.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler, escapeRegex, normalizeStateCode, paginationMeta, parsePagination } from '../utils/http.js';

const PUBLIC_FIELDS = '-__v -createdAt';

const CATEGORY_LABEL = {
  emergency_helpline: 'Emergency helplines',
  national_agency: 'National agencies',
  state_sdma: 'State disaster authorities',
  forecast_warning: 'Forecasts & warnings',
  rescue_response: 'Rescue & response',
  health: 'Health',
};

/**
 * Public resource list. By default only verified resources are shown;
 * ?includeUnverified=true also returns pending ones (flagged, never badged).
 * ?state=KA returns national resources plus that state's.
 */
export const list = asyncHandler(async (req, res) => {
  const { category, state, hazard, verified, includeUnverified, q } = req.query;
  const pg = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });

  const and = [{ isActive: true }];
  if (category) and.push({ category });
  if (verified !== undefined) and.push({ verified });
  else if (!includeUnverified) and.push({ verified: true });
  if (state) and.push({ $or: [{ scope: 'national' }, { stateCode: normalizeStateCode(state) }] });
  if (hazard) and.push({ $or: [{ hazards: hazard }, { hazards: { $size: 0 } }] });
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    and.push({ $or: [{ title: rx }, { organization: rx }, { description: rx }] });
  }
  const filter = { $and: and };

  const [rows, total] = await Promise.all([
    Resource.find(filter).select(PUBLIC_FIELDS).sort({ priority: 1, title: 1 }).skip(pg.skip).limit(pg.limit).lean(),
    Resource.countDocuments(filter),
  ]);
  ok(res, rows, paginationMeta(pg, total));
});

export const categories = asyncHandler(async (_req, res) => {
  const counts = await Resource.aggregate([
    { $match: { isActive: true, verified: true } },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);
  const byCat = new Map(counts.map((c) => [c._id, c.count]));
  ok(res, RESOURCE_CATEGORIES.map((key) => ({ key, label: CATEGORY_LABEL[key], count: byCat.get(key) || 0 })));
});

export const getBySlug = asyncHandler(async (req, res) => {
  const r = await Resource.findOne({ slug: req.params.slug, isActive: true }).select(PUBLIC_FIELDS).lean();
  if (!r) throw ApiError.notFound('Resource not found');
  ok(res, r);
});
