import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as c from '../controllers/analyze.controller.js';
import * as v from '../validators/analyze.validators.js';
import validate from '../middleware/validate.js';
import { weatherConfig } from '../services/weather.service.js';

const r = Router();
r.use(rateLimit({
  windowMs: 60_000, limit: Math.max(10, Math.floor(weatherConfig().rateLimitPerMin / 2)), standardHeaders: 'draft-7', legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.RATE_LIMIT_IN_TESTS !== 'true',
  handler: (_q, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many analysis requests. Please wait a moment.' } }),
}));
// The explanation costs an LLM call: allow far fewer per minute than plain analysis.
const explainLimiter = rateLimit({
  windowMs: 60_000, limit: Number.parseInt(process.env.EXPLAIN_RATE_LIMIT_PER_MIN ?? '', 10) || 10, standardHeaders: 'draft-7', legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' && process.env.RATE_LIMIT_IN_TESTS !== 'true',
  handler: (_q, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many explanation requests. Please wait a minute.' } }),
});
r.post('/', validate(v.analyze), c.analyze);
r.post('/explain', explainLimiter, validate(v.explain), c.explain);
r.get('/model-info', c.modelInfo);
export default r;
