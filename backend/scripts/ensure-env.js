#!/usr/bin/env node
/**
 * Append missing variables to the user's EXISTING .env, without touching
 * anything already there (no overwrite, rename, reorder or delete).
 *
 *   node scripts/ensure-env.js            # append missing vars
 *   node scripts/ensure-env.js --dry-run  # only report what would be added
 *
 * JWT secrets are generated with crypto.randomBytes. NVIDIA_API_KEY is added
 * empty for you to fill in. Values are never printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { findEnvFiles, parseEnvKeys, detectMongoUri } from '../src/config/envDetect.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(__dirname, '..');
const dryRun = process.argv.includes('--dry-run');

const files = findEnvFiles(BACKEND_DIR);
if (!files.length) {
  console.error('No existing .env found in the project root or /backend. Nothing was created.');
  process.exit(1);
}

// Merge keys across all loaded files (root + backend) so a var in either counts as present.
const present = new Set();
const merged = {};
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  for (const k of parseEnvKeys(text)) present.add(k);
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m) merged[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

if (!detectMongoUri(merged)) {
  console.warn('Warning: no MongoDB connection string detected in your .env. Add MONGODB_URI before starting the API.');
}

const secret = () => crypto.randomBytes(48).toString('hex');
const wanted = [
  ['NODE_ENV', 'development'],
  ['PORT', '5000'],
  ['CORS_ORIGIN', 'http://localhost:5173'],
  ['JWT_SECRET', secret()],
  ['JWT_REFRESH_SECRET', secret()],
  ['JWT_ACCESS_TTL', '15m'],
  ['JWT_REFRESH_TTL', '7d'],
  ['AI_SERVICE_URL', 'http://localhost:8000'],
  ['AI_SERVICE_TIMEOUT_MS', '15000'],
  ['AI_SERVICE_TOKEN', secret()],
  ['NVIDIA_API_KEY', ''],
  ['NVIDIA_API_BASE_URL', 'https://integrate.api.nvidia.com/v1'],
  ['NVIDIA_MODEL', 'nvidia/nemotron-3.5-bolt-e4b'],
  ['WEATHER_PROVIDER', 'open-meteo'],
  ['OPEN_METEO_BASE_URL', 'https://api.open-meteo.com/v1'],
  ['NASA_POWER_BASE_URL', 'https://power.larc.nasa.gov/api'],
  ['WEATHER_CACHE_TTL_SECONDS', '600'],
  ['RATE_LIMIT_WINDOW_MS', '900000'],
  ['RATE_LIMIT_MAX', '300'],
  ['LOG_LEVEL', 'info'],
];

const missing = wanted.filter(([k]) => !present.has(k));
const ROOT = path.resolve(BACKEND_DIR, '..');
// Append to an existing ".env" if there is one. If the user's settings live only in a
// differently named file (e.g. atlas-credentials.env), leave that file untouched and
// put the app settings in a new <root>/.env instead.
const target = files.find((f) => path.basename(f) === '.env') || path.join(ROOT, '.env');
const createsNew = !fs.existsSync(target);
const rel = path.relative(ROOT, target) || '.env';

if (!missing.length) {
  console.log(`All required variables already present (${files.map((f) => path.relative(path.resolve(BACKEND_DIR, '..'), f)).join(', ')}). Nothing changed.`);
  process.exit(0);
}

console.log(
  `${dryRun ? '[dry-run] Would ' : ''}${createsNew ? 'create' : 'append'} ${missing.length} missing variable(s) ${createsNew ? 'in new' : 'to'} ${rel}` +
    `${createsNew ? ` (your ${files.map((f) => path.basename(f)).join(', ')} stays untouched)` : ''}:`,
);
for (const [k] of missing) console.log(`  + ${k}${k.includes('SECRET') || k === 'AI_SERVICE_TOKEN' ? ' (generated)' : k === 'NVIDIA_API_KEY' ? ' (empty - fill in later)' : ''}`);

if (!dryRun) {
  const existing = createsNew ? '' : fs.readFileSync(target, 'utf8');
  const sep = existing.length && !existing.endsWith('\n') ? '\n' : '';
  const block =
    `${sep}\n# ---- Added by scripts/ensure-env.js on ${new Date().toISOString().slice(0, 10)} (only missing keys) ----\n` +
    missing.map(([k, v]) => `${k}=${v}`).join('\n') +
    '\n';
  fs.appendFileSync(target, block, 'utf8');
  console.log(createsNew ? `Done. Created ${rel}; your other env files were not modified.` : 'Done. Existing lines were not modified.');
}
