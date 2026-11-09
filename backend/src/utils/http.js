/** Small HTTP helpers shared by controllers. */

/** Wrap an async route handler so rejections reach the error middleware. */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Escape user input for safe use inside a RegExp (prevents ReDoS / regex injection). */
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Normalise ?page & ?limit. Defaults page=1, limit=20, max limit=100.
 * @returns {{ page:number, limit:number, skip:number }}
 */
export function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10);
  const limit = Math.min(maxLimit, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

/** Pagination block for the response `meta`. */
export function paginationMeta({ page, limit }, total) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 };
}

/** Accept "KA", "ka" or "IN-KA" and return "IN-KA". */
export function normalizeStateCode(code) {
  if (!code) return undefined;
  const c = String(code).trim().toUpperCase();
  return c.startsWith('IN-') ? c : `IN-${c}`;
}

/** Client IP + UA for audit/session records (trust proxy is enabled in app.js). */
export const clientInfo = (req) => ({
  ip: (req.ip || '').slice(0, 64),
  userAgent: String(req.get?.('user-agent') || '').slice(0, 300),
});
