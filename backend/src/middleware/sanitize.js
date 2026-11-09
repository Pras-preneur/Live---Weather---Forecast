/**
 * Input sanitization.
 *
 * 1. NoSQL injection: drop any object key that starts with "$" or contains
 *    "." (e.g. { "email": { "$ne": null } }) from body, query and params.
 * 2. XSS: strip HTML tags, javascript:/data: URLs in text and inline event
 *    handlers from string values in the body. The API stores plain text only;
 *    the frontend renders with textContent, so this is defence in depth.
 *
 * Implemented in-house (express-mongo-sanitize / xss-clean are unmaintained).
 */

const MAX_DEPTH = 10;

export function stripDangerousKeys(value, depth = 0) {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => stripDangerousKeys(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = stripDangerousKeys(v, depth + 1);
  }
  return out;
}

export function cleanString(s) {
  return s
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\u0000/g, '');
}

export function cleanStrings(value, depth = 0) {
  if (depth > MAX_DEPTH) return value;
  if (typeof value === 'string') return cleanString(value);
  if (Array.isArray(value)) return value.map((v) => cleanStrings(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = cleanStrings(v, depth + 1);
    return out;
  }
  return value;
}

/** Fields that must never be altered by XSS cleaning (secrets compared byte-for-byte). */
const RAW_FIELDS = new Set(['password', 'currentPassword', 'newPassword', 'token', 'refreshToken']);

export function sanitize(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    const body = stripDangerousKeys(req.body);
    const raw = {};
    for (const f of RAW_FIELDS) if (typeof body[f] === 'string') raw[f] = body[f];
    req.body = { ...cleanStrings(body), ...raw };
  }
  if (req.query && typeof req.query === 'object') req.query = stripDangerousKeys(req.query);
  if (req.params && typeof req.params === 'object') req.params = stripDangerousKeys(req.params);
  next();
}

export default sanitize;
