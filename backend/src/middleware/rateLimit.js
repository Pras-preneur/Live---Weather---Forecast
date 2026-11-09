/**
 * express-rate-limit instances. In-memory store by default; Phase 8 can plug
 * in rate-limit-redis when REDIS_URL is set for multi-instance deployments.
 */
import rateLimit from 'express-rate-limit';
import config from '../config/env.js';

const handler = (_req, res, _next, options) =>
  res.status(options.statusCode).json({
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down and try again shortly.' },
  });

const skipInTest = () => process.env.NODE_ENV === 'test' && process.env.RATE_LIMIT_IN_TESTS !== 'true';

/** General API limiter (all /api/v1 routes except health). */
export const apiLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.max,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => skipInTest() || req.path === '/health',
  handler,
});

/** Strict limiter for credential endpoints (login, register, password reset). */
export const authLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.authMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: skipInTest,
  handler,
});
