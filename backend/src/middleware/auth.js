/**
 * Authentication + role-based access control.
 *
 *   authenticate      -> 401 unless a valid, current access token is present
 *   optionalAuth      -> attaches req.user when a valid token is present, else continues as guest
 *   authorize('admin')-> 403 unless req.user.role is allowed
 *
 * The user is re-loaded on every request so deactivation, role changes and
 * "logout everywhere" (tokenVersion bump) take effect immediately.
 */
import User from '../models/User.js';
import { ApiError } from '../utils/apiResponse.js';
import { verifyAccessToken } from '../services/token.service.js';

function bearer(req) {
  const h = req.get('authorization') || '';
  const [scheme, token] = h.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

async function resolveUser(token) {
  const claims = verifyAccessToken(token);
  const user = await User.findById(claims.sub).select('+tokenVersion').lean();
  if (!user || !user.isActive) throw ApiError.unauthorized('Account not found or disabled');
  if ((user.tokenVersion ?? 0) !== claims.tv) throw new ApiError(401, 'TOKEN_REVOKED', 'Session has been revoked; please sign in again');
  return { id: String(user._id), _id: user._id, role: user.role, email: user.email, name: user.name };
}

export async function authenticate(req, _res, next) {
  try {
    const token = bearer(req);
    if (!token) throw ApiError.unauthorized();
    req.user = await resolveUser(token);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req, _res, next) {
  const token = bearer(req);
  if (!token) return next();
  try {
    req.user = await resolveUser(token);
  } catch {
    // invalid/expired token on a public route: treat as guest
  }
  return next();
}

export const authorize =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    return next();
  };
