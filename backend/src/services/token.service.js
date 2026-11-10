/**
 * JWT access + refresh tokens.
 *
 * Access token  : short-lived (15m), sent as "Authorization: Bearer".
 *                 Claims: sub, role, tv (tokenVersion).
 * Refresh token : long-lived (7d), httpOnly cookie (or body for non-browser
 *                 clients). Claims: sub, tv, jti. Rotated on every refresh;
 *                 only sha256(jti) is stored on the user. Presenting a valid
 *                 but already-rotated token = reuse -> all sessions revoked.
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import config from '../config/env.js';
import { ApiError } from '../utils/apiResponse.js';

export const REFRESH_COOKIE = 'wip_rt';

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

function requireSecrets() {
  if (!config.jwt.secret || !config.jwt.refreshSecret) {
    throw new ApiError(500, 'CONFIG_ERROR', 'JWT secrets are not configured. Run "npm run env:ensure".');
  }
}

const baseOpts = () => ({ issuer: config.jwt.issuer, audience: config.jwt.audience });

export function signAccessToken(user) {
  requireSecrets();
  return jwt.sign(
    { sub: String(user._id), role: user.role, tv: user.tokenVersion ?? 0 },
    config.jwt.secret,
    { ...baseOpts(), expiresIn: config.jwt.accessTtl, algorithm: 'HS256' },
  );
}

/** remember=false gives a short-lived token that the browser drops when it closes (session cookie). */
export const SHORT_REFRESH_TTL = '1d';

export function signRefreshToken(user, { remember = true } = {}) {
  requireSecrets();
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: String(user._id), tv: user.tokenVersion ?? 0, jti, rem: remember ? 1 : 0 }, config.jwt.refreshSecret, {
    ...baseOpts(),
    expiresIn: remember ? config.jwt.refreshTtl : SHORT_REFRESH_TTL,
    algorithm: 'HS256',
  });
  const { exp } = jwt.decode(token);
  return { token, jti, jtiHash: sha256(jti), expiresAt: new Date(exp * 1000) };
}

function verify(token, secret, kind) {
  requireSecrets();
  try {
    return jwt.verify(token, secret, { ...baseOpts(), algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw new ApiError(401, 'TOKEN_EXPIRED', `${kind} token expired`);
    throw new ApiError(401, 'INVALID_TOKEN', `Invalid ${kind.toLowerCase()} token`);
  }
}

export const verifyAccessToken = (t) => verify(t, config.jwt.secret, 'Access');
export const verifyRefreshToken = (t) => verify(t, config.jwt.refreshSecret, 'Refresh');

export function refreshCookieOptions(expiresAt, remember = true) {
  return {
    httpOnly: true,
    secure: config.cookies.secure,
    sameSite: config.cookies.sameSite,
    path: '/api/v1/auth',
    ...(remember ? { expires: expiresAt } : {}), // no expiry = session cookie
  };
}

/** Random opaque token for password reset links; only its hash is stored. */
export function createResetToken() {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, tokenHash: sha256(token) };
}
