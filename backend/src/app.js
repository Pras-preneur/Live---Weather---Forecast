/**
 * Express application (no listen here, so tests can import it directly).
 *
 * Middleware order: security headers -> CORS allowlist -> compression ->
 * body/cookie parsing (size-limited) -> sanitization (NoSQL injection, XSS)
 * -> request log -> rate limit -> routes -> 404 -> error handler.
 */
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import config from './config/env.js';
import apiV1 from './routes/index.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { sanitize } from './middleware/sanitize.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { openapiSpec } from './docs/openapi.js';
import logger from './utils/logger.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Render / AWS ALB / nginx
  app.set('query parser', 'simple'); // no nested objects from ?a[b]=c

  // Strict CSP everywhere except Swagger UI, which needs inline scripts/styles.
  const strictHelmet = helmet();
  const docsHelmet = helmet({ contentSecurityPolicy: false });
  app.use((req, res, next) => (req.path.startsWith('/api/v1/docs') ? docsHelmet : strictHelmet)(req, res, next));
  app.use(
    cors({
      origin(origin, cb) {
        // allow same-origin / curl (no Origin header) and the configured allowlist
        if (!origin || config.corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true, // refresh-token cookie
      exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'Content-Disposition'],
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitize);

  app.use((req, res, next) => {
    const t0 = Date.now();
    res.on('finish', () => logger.http(`${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${Date.now() - t0}ms`));
    next();
  });

  app.get('/', (_req, res) =>
    res.json({ success: true, data: { name: 'Weather Impact Preparedness API', docs: '/api/v1/docs', health: '/api/v1/health' } }),
  );

  // API docs (OpenAPI JSON + Swagger UI)
  app.get('/api/v1/openapi.json', (_req, res) => res.json(openapiSpec));
  app.use(
    '/api/v1/docs',
    swaggerUi.serve,
    swaggerUi.setup(openapiSpec, { customSiteTitle: 'Weather Preparedness API', swaggerOptions: { persistAuthorization: true } }),
  );

  app.use('/api/v1', apiLimiter, apiV1);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export default createApp;
