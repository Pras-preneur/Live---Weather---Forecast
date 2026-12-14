import { mailConfigured, sendPasswordReset } from '../services/mail.service.js';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Location from '../models/Location.js';
import config from '../config/env.js';
import logger from '../utils/logger.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler, clientInfo } from '../utils/http.js';
import { activity } from '../services/audit.service.js';
import {
  REFRESH_COOKIE, sha256, signAccessToken, signRefreshToken, verifyRefreshToken,
  refreshCookieOptions, createResetToken,
} from '../services/token.service.js';

const BCRYPT_ROUNDS = 12;
// Real bcrypt hash (computed once, lazily) so login takes similar time for unknown emails.
let dummyHash;
const getDummyHash = async () => (dummyHash ||= await bcrypt.hash('timing-equaliser-not-a-password', BCRYPT_ROUNDS));

const LOCATION_FIELDS = 'code name nameHi type stateCode point hazardTags';

/** Create access + refresh tokens, record the session, set the cookie. */
async function issueSession(user, req, res, { remember = true, tokenInBody = req.get('x-token-delivery') === 'body' } = {}) {
  const accessToken = signAccessToken(user);
  const refresh = signRefreshToken(user, { remember });
  const now = Date.now();

  const sessions = (user.sessions || []).filter((s) => s.expiresAt.getTime() > now);
  sessions.push({ jtiHash: refresh.jtiHash, expiresAt: refresh.expiresAt, ...clientInfo(req) });
  // keep the newest N sessions
  user.sessions = sessions.slice(-config.jwt.maxSessionsPerUser);
  await user.save();

  res.cookie(REFRESH_COOKIE, refresh.token, refreshCookieOptions(refresh.expiresAt, remember));
  return {
    accessToken,
    tokenType: 'Bearer',
    expiresIn: config.jwt.accessTtl,
    // Only for non-browser clients. Browsers get the httpOnly cookie, so page scripts never see the token.
    ...(tokenInBody ? { refreshToken: refresh.token } : {}),
    refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    user: user.toJSON(),
  };
}

function clearRefreshCookie(res) {
  const { expires: _e, ...opts } = refreshCookieOptions(new Date(0));
  res.clearCookie(REFRESH_COOKIE, opts);
}

const readRefreshToken = (req) => req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken || null;

const withSecrets = (q) => q.select('+passwordHash +tokenVersion +sessions');

// ---------------------------------------------------------------- register / login

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw ApiError.conflict('An account with this email already exists');

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.create({ name, email, passwordHash });
  await activity(user._id, 'register', 'Account created');
  ok(res, await issueSession(user, req, res), undefined, 201);
});

export const login = asyncHandler(async (req, res) => {
  const { email, password, remember = true } = req.body;
  const user = await withSecrets(User.findOne({ email }));
  const valid = await bcrypt.compare(password, user?.passwordHash || (await getDummyHash()));
  if (!user || !valid) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  if (!user.isActive) throw new ApiError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact an administrator.');

  user.lastLoginAt = new Date();
  await activity(user._id, 'login', 'Signed in', { ip: clientInfo(req).ip });
  ok(res, await issueSession(user, req, res, { remember }));
});

// ---------------------------------------------------------------- refresh / logout

export const refresh = asyncHandler(async (req, res) => {
  const token = readRefreshToken(req);
  if (!token) throw ApiError.unauthorized('Refresh token missing');

  let claims;
  try {
    claims = verifyRefreshToken(token);
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }

  const user = await withSecrets(User.findById(claims.sub));
  if (!user || !user.isActive || (user.tokenVersion ?? 0) !== claims.tv) {
    clearRefreshCookie(res);
    throw new ApiError(401, 'TOKEN_REVOKED', 'Session has been revoked; please sign in again');
  }

  const jtiHash = sha256(claims.jti);
  const idx = user.sessions.findIndex((s) => s.jtiHash === jtiHash);
  if (idx === -1) {
    // A valid token that was already rotated: likely stolen. Revoke everything.
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    user.sessions = [];
    await user.save();
    clearRefreshCookie(res);
    logger.warn(`Refresh token reuse detected for user ${user._id}; all sessions revoked`);
    throw new ApiError(401, 'REFRESH_REUSE', 'Session expired for security reasons; please sign in again');
  }

  user.sessions.splice(idx, 1);
  // A cookie session never gets the token in the body, whatever headers are sent.
  const tokenInBody = !req.cookies?.[REFRESH_COOKIE];
  ok(res, await issueSession(user, req, res, { remember: claims.rem !== 0, tokenInBody })); // keep the user's choice across rotation
});

export const logout = asyncHandler(async (req, res) => {
  const token = readRefreshToken(req);
  if (token) {
    try {
      const claims = verifyRefreshToken(token);
      await User.updateOne({ _id: claims.sub }, { $pull: { sessions: { jtiHash: sha256(claims.jti) } } });
    } catch {
      // expired/invalid token: nothing to revoke
    }
  }
  clearRefreshCookie(res);
  ok(res, { message: 'Signed out' });
});

export const logoutAll = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 }, $set: { sessions: [] } });
  clearRefreshCookie(res);
  ok(res, { message: 'Signed out of all devices' });
});

// ---------------------------------------------------------------- profile

async function loadProfile(id) {
  const user = await User.findById(id)
    .populate('profile.homeLocation', LOCATION_FIELDS)
    .populate('profile.savedLocations.location', LOCATION_FIELDS);
  if (!user) throw ApiError.notFound('User not found');
  return user.toJSON();
}

export const me = asyncHandler(async (req, res) => ok(res, await loadProfile(req.user._id)));

export const updateMe = asyncHandler(async (req, res) => {
  const { name, profile = {} } = req.body;
  const $set = {};
  const $unset = {};
  if (name) $set.name = name;
  for (const [k, v] of Object.entries(profile)) {
    if (k === 'homeLocation' && v && !(await Location.exists({ _id: v }))) {
      throw ApiError.badRequest('homeLocation does not exist');
    }
    if (v === null) $unset[`profile.${k}`] = '';
    else $set[`profile.${k}`] = v;
  }
  const update = {};
  if (Object.keys($set).length) update.$set = $set;
  if (Object.keys($unset).length) update.$unset = $unset;
  if (Object.keys(update).length) await User.updateOne({ _id: req.user._id }, update);
  ok(res, await loadProfile(req.user._id));
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await withSecrets(User.findById(req.user._id));
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new ApiError(400, 'INVALID_CREDENTIALS', 'Current password is incorrect');
  }
  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // revoke every other device
  user.sessions = [];
  ok(res, await issueSession(user, req, res));
});

// ---------------------------------------------------------------- password reset

/**
 * Always answers 200 with the same message so emails can't be enumerated.
 * With SMTP_HOST set the link is emailed. Without it:
 *  - non-production with DEV_RESET_LINK=true: the reset link is returned in the response (devResetUrl)
 *  - otherwise: nothing is returned and a warning is logged (no token in logs)
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const generic = { message: 'If an account exists for that email, a reset link has been sent.' };
  const user = await User.findOne({ email: req.body.email, isActive: true });
  if (!user) return ok(res, generic);

  const { token, tokenHash } = createResetToken();
  const expiresAt = new Date(Date.now() + config.passwordReset.ttlMinutes * 60 * 1000);
  await User.updateOne({ _id: user._id }, { $set: { 'passwordReset.tokenHash': tokenHash, 'passwordReset.expiresAt': expiresAt } });

  const url = `${config.passwordReset.url}?token=${token}`;
  if (mailConfigured()) {
    const sent = await sendPasswordReset(user.email, { name: user.name, url, ttlMinutes: config.passwordReset.ttlMinutes });
    if (!sent) logger.warn(`Password reset email for user ${user._id} could not be delivered`);
    return ok(res, generic); // same answer whether or not it was delivered
  }
  if (config.isProd || !config.passwordReset.devLink) {
    logger.warn(`Password reset requested for user ${user._id}, but no email transport is configured`);
    return ok(res, generic);
  }
  return ok(res, { ...generic, devResetUrl: url, devResetToken: token, expiresAt });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({
    'passwordReset.tokenHash': sha256(req.body.token),
    'passwordReset.expiresAt': { $gt: new Date() },
  }).select('+passwordReset.tokenHash +passwordReset.expiresAt');
  if (!user) throw new ApiError(400, 'INVALID_RESET_TOKEN', 'Reset link is invalid or has expired');

  await User.updateOne(
    { _id: user._id },
    {
      $set: { passwordHash: await bcrypt.hash(req.body.password, BCRYPT_ROUNDS), sessions: [] },
      $unset: { passwordReset: '' },
      $inc: { tokenVersion: 1 },
    },
  );
  await activity(user._id, 'password_reset', 'Password was reset');
  clearRefreshCookie(res);
  ok(res, { message: 'Password updated. Please sign in with your new password.' });
});

// ---------------------------------------------------------------- saved locations

const MAX_SAVED = 20;

export const saveLocation = asyncHandler(async (req, res) => {
  const { locationId, label } = req.body;
  const loc = await Location.findById(locationId).select('name').lean();
  if (!loc) throw ApiError.notFound('Location not found');

  const user = await User.findById(req.user._id).select('profile.savedLocations');
  const list = user.profile.savedLocations;
  const existing = list.find((s) => String(s.location) === locationId);
  if (existing) {
    if (label !== undefined) existing.label = label;
  } else {
    if (list.length >= MAX_SAVED) throw ApiError.badRequest(`You can save up to ${MAX_SAVED} locations`);
    list.push({ location: locationId, label });
    await activity(req.user._id, 'location_saved', `Saved ${loc.name}`, { locationId });
  }
  await user.save();
  ok(res, (await loadProfile(req.user._id)).profile.savedLocations, undefined, existing ? 200 : 201);
});

export const removeSavedLocation = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $pull: { 'profile.savedLocations': { location: req.params.locationId } } });
  ok(res, (await loadProfile(req.user._id)).profile.savedLocations);
});
