/**
 * Pure helpers for locating the existing .env file and detecting the MongoDB
 * connection settings inside it. No side effects, no dependencies, so they
 * are easy to unit test.
 */
import fs from 'node:fs';
import path from 'node:path';

/** Variable names checked, in priority order, for the Mongo connection string. */
export const MONGO_URI_KEYS = ['MONGODB_URI', 'MONGO_URI', 'MONGO_URL', 'DATABASE_URL', 'DB_URI'];

/** Variable names checked for an explicit database name. */
export const DB_NAME_KEYS = ['DB_NAME', 'MONGODB_DB', 'MONGO_DB', 'MONGODB_DATABASE'];

export const DEFAULT_DB_NAME = 'weather_preparedness';

const isMongoUri = (v) =>
  typeof v === 'string' && /^mongodb(\+srv)?:\/\//i.test(v.trim().replace(/^['"]/, ''));

/** ".env" and any "<name>.env" (e.g. atlas-credentials.env). Templates like ".env.example" are not matched. */
export const isEnvFileName = (name) => name === '.env' || (name.endsWith('.env') && name.length > 4);

/** Env files in one directory: ".env" first, then the others alphabetically. */
function envFilesIn(dir) {
  let names;
  try {
    names = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return names
    .filter((d) => d.isFile() && isEnvFileName(d.name))
    .map((d) => d.name)
    .sort((a, b) => (a === '.env' ? -1 : b === '.env' ? 1 : a.localeCompare(b)))
    .map((n) => path.join(dir, n));
}

/**
 * Return the existing env files to load: project root first, then /backend.
 * In each folder ".env" wins, then any other "*.env" file. Because dotenv
 * never overrides an already-set variable, earlier files take priority.
 * @param {string} backendDir absolute path to the backend folder
 */
export function findEnvFiles(backendDir) {
  const root = path.resolve(backendDir, '..');
  const all = [...envFilesIn(root), ...envFilesIn(path.resolve(backendDir))];
  return all.filter((p, i) => all.indexOf(p) === i);
}

/**
 * Detect the Mongo URI from an env-like object.
 * Known keys win; otherwise any variable whose value looks like a Mongo URI.
 * @returns {{ key: string, uri: string } | null}
 */
export function detectMongoUri(env) {
  for (const key of MONGO_URI_KEYS) {
    if (isMongoUri(env[key])) return { key, uri: env[key].trim() };
  }
  for (const [key, value] of Object.entries(env)) {
    if (isMongoUri(value)) return { key, uri: value.trim() };
  }
  return null;
}

/**
 * Database name: explicit variable > path segment of the URI > default.
 * @returns {{ name: string, source: string }}
 */
export function detectDbName(env, uri) {
  for (const key of DB_NAME_KEYS) {
    if (env[key] && String(env[key]).trim()) return { name: String(env[key]).trim(), source: key };
  }
  const fromUri = dbNameFromUri(uri);
  if (fromUri) return { name: fromUri, source: 'uri' };
  return { name: DEFAULT_DB_NAME, source: 'default' };
}

/** Extract "/dbname" from a Mongo URI, if present. */
export function dbNameFromUri(uri) {
  if (!uri) return null;
  const m = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/i);
  const name = m && decodeURIComponent(m[1] || '').trim();
  return name || null;
}

/**
 * Parse a dotenv-style file into an ordered list of keys (used by ensure-env
 * to append only what is missing, without rewriting the file).
 */
export function parseEnvKeys(text) {
  const keys = new Set();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (m) keys.add(m[1]);
  }
  return keys;
}
