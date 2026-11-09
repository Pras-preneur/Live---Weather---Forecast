import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { weatherConfig } from '../services/weather.service.js';
import * as c from '../controllers/weather.controller.js';
import * as v from '../validators/weather.validators.js';
import validate from '../middleware/validate.js';

const r = Router();

// The provider is a shared free service: keep each client's burst modest on top of the global limiter.
r.use(rateLimit({
  windowMs: 60_000, limit: weatherConfig().rateLimitPerMin, standardHeaders: 'draft-7', legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.RATE_LIMIT_IN_TESTS !== 'true',
  handler: (_q, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many weather requests. Please wait a moment.' } }),
}));

r.get('/current', validate(v.point), c.current);
r.get('/forecast', validate(v.point), c.forecast);
r.get('/overview', c.overview);
r.get('/location/:code', validate(v.byCode), c.byLocation);

export default r;
