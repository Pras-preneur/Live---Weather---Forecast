/**
 * Loads the user's EXISTING .env file(s) and exposes a typed config object.
 *
 * Order: <project root>/.env, then backend/.env. Values already present in
 * process.env (e.g. injected by docker-compose env_file) are never overridden.
 * This module only READS .env; it never writes, renames or deletes it.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { findEnvFiles, detectMongoUri, detectDbName } from './envDetect.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_DIR = path.resolve(__dirname, '..', '..');
export const PROJECT_ROOT = path.resolve(BACKEND_DIR, '..');

const loadedEnvFiles = findEnvFiles(BACKEND_DIR);
for (const file of loadedEnvFiles) {
  dotenv.config({ path: file, override: false, quiet: true });
}

const mongo = detectMongoUri(process.env);
const db = detectDbName(process.env, mongo?.uri);

const int = (v, d) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d);
const list = (v, d) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : d);

export const config = Object.freeze({
  env: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: int(process.env.PORT, 5000),
  corsOrigins: list(process.env.CORS_ORIGIN, ['http://localhost:5173']),

  loadedEnvFiles: loadedEnvFiles.map((f) => path.relative(PROJECT_ROOT, f) || '.env'),

  mongo: {
    uri: mongo?.uri || null,
    uriKey: mongo?.key || null,
    dbName: db.name,
    dbNameSource: db.source,
    serverSelectionTimeoutMS: int(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS, 10000),
    maxRetries: int(process.env.MONGO_MAX_RETRIES, 5),
    autoIndex: process.env.MONGO_AUTO_INDEX !== 'false',
  },

  jwt: {
    secret: process.env.JWT_SECRET || null,
    refreshSecret: process.env.JWT_REFRESH_SECRET || null,
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
    issuer: 'weather-preparedness-api',
    audience: 'weather-preparedness-web',
    maxSessionsPerUser: int(process.env.MAX_SESSIONS_PER_USER, 10),
  },

  cookies: {
    // Frontend is hosted separately (cross-site) in production, which needs SameSite=None; Secure.
    sameSite: process.env.COOKIE_SAMESITE || (process.env.NODE_ENV === 'production' ? 'none' : 'lax'),
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production',
  },

  passwordReset: {
    devLink: process.env.DEV_RESET_LINK === 'true',
    ttlMinutes: int(process.env.PASSWORD_RESET_TTL_MINUTES, 30),
    // Public URL of the frontend reset page; the token is appended as ?token=
    url: process.env.PASSWORD_RESET_URL || 'http://localhost:5173/#/reset',
  },

  rateLimit: {
    windowMs: int(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: int(process.env.RATE_LIMIT_MAX, 300),
    authMax: int(process.env.RATE_LIMIT_AUTH_MAX, 20),
  },

  aiService: {
    url: process.env.AI_SERVICE_URL || 'http://localhost:8000',
    timeoutMs: int(process.env.AI_SERVICE_TIMEOUT_MS, 15000),
  },

  admin: {
    email: process.env.ADMIN_EMAIL || null,
    password: process.env.ADMIN_PASSWORD || null,
  },
});

export default config;
