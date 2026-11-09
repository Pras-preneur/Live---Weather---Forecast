/**
 * Single MongoDB connection module (Mongoose).
 *
 * - connects before the HTTP server starts accepting requests
 * - exponential backoff retries with serverSelectionTimeoutMS
 * - logs only a masked "MongoDB connected: <host> / <db>" line
 * - turns common Atlas failures into actionable messages
 * - graceful shutdown on SIGINT / SIGTERM
 */
import dns from 'node:dns';
import mongoose from 'mongoose';
import config from './env.js';
import logger from '../utils/logger.js';
import { describeCluster, scrubSecrets } from '../utils/mask.js';

const STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
let listenersAttached = false;
let shuttingDown = false;

export const clusterLabel = () => describeCluster(config.mongo.uri);

/** Explain a connection failure in terms the user can act on. */
export function diagnoseConnectionError(err) {
  const msg = scrubSecrets(`${err?.name || ''} ${err?.message || ''} ${err?.cause?.message || ''}`);
  const code = err?.code || err?.cause?.code;

  if (/querySrv|ENOTFOUND|EAI_AGAIN|ESERVFAIL|ECONNREFUSED.*_mongodb\._tcp/i.test(msg) || code === 'ENOTFOUND') {
    return 'DNS/SRV lookup failed. Check the cluster host in your connection string, your internet/DNS, and that your network allows SRV lookups (try a mobile hotspot, set your PC DNS to 8.8.8.8, or use the non-SRV "mongodb://" string from Atlas).';
  }
  if (/bad auth|authentication failed|auth.*fail|code: 18|AuthenticationFailed/i.test(msg) || code === 18 || code === 8000) {
    return 'Authentication failed. Check the database username/password in your .env (URL-encode special characters such as @ : / ? # in the password).';
  }
  if (/whitelist|IP.*(not|isn't).*allowed|ServerSelection|timed out|ETIMEDOUT|ECONNRESET/i.test(msg)) {
    return 'Could not reach any cluster node in time. Most often your current IP is not on the Atlas Network Access (IP Access List). Add it in Atlas -> Network Access, then retry.';
  }
  if (/Invalid scheme|Invalid connection string|URI must include hostname/i.test(msg)) {
    return 'The MongoDB connection string is malformed. It must start with mongodb:// or mongodb+srv://.';
  }
  return 'Unexpected MongoDB connection error. See the (credential-free) message above.';
}

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  const c = mongoose.connection;
  c.on('connected', () => logger.info(`MongoDB connected: ${clusterLabel()} / ${c.name}`));
  c.on('reconnected', () => logger.info('MongoDB reconnected'));
  c.on('disconnected', () => {
    if (!shuttingDown) logger.warn('MongoDB disconnected; the driver will try to reconnect');
  });
  c.on('error', (err) => logger.error(`MongoDB error: ${scrubSecrets(err.message)}`));
}

/** True when the failure is the DNS SRV lookup of a mongodb+srv:// host (not a credentials or IP problem). */
export const isSrvDnsError = (err) =>
  /querySrv|_mongodb\._tcp/i.test(`${err?.message || ''} ${err?.cause?.message || ''}`) ||
  (err?.syscall === 'querySrv');

const PUBLIC_DNS = ['8.8.8.8', '1.1.1.1', '9.9.9.9'];
let dnsFallbackUsed = false;

/**
 * Some networks / Windows setups refuse SRV queries on the default resolver (querySrv ECONNREFUSED).
 * Switch Node's resolver to public DNS (override with MONGO_DNS_SERVERS=ip,ip). Done at most once.
 * Returns the servers now in use, or null when nothing was changed.
 */
export function useFallbackDns(setServers = (l) => dns.setServers(l)) {
  if (dnsFallbackUsed) return null;
  dnsFallbackUsed = true;
  const list = (process.env.MONGO_DNS_SERVERS || '').split(',').map((x) => x.trim()).filter(Boolean);
  const servers = list.length ? list : PUBLIC_DNS;
  setServers(servers);
  return servers;
}
export const resetDnsFallbackForTests = () => { dnsFallbackUsed = false; };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Connect with exponential backoff (1s, 2s, 4s, 8s ... capped at 30s).
 * Throws a descriptive error after maxRetries attempts.
 */
export async function connectDB({ maxRetries = config.mongo.maxRetries } = {}) {
  if (!config.mongo.uri) {
    const err = new Error(
      'No MongoDB connection string found. Looked in: ' +
        (config.loadedEnvFiles.length ? config.loadedEnvFiles.join(', ') : '<project>/.env and backend/.env (neither exists)') +
        '. Set MONGODB_URI (or MONGO_URI / MONGO_URL / DATABASE_URL / DB_URI) to a mongodb:// or mongodb+srv:// URI.',
    );
    err.code = 'MONGO_URI_MISSING';
    throw err;
  }

  attachListeners();
  mongoose.set('strictQuery', true);
  if (process.env.MONGO_DNS_SERVERS) {
    useFallbackDns();
    logger.info(`Using DNS servers from MONGO_DNS_SERVERS for the MongoDB lookup`);
  }

  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      logger.info(`Connecting to MongoDB ${clusterLabel()} / ${config.mongo.dbName} (attempt ${attempt}/${maxRetries})`);
      await mongoose.connect(config.mongo.uri, {
        dbName: config.mongo.dbName,
        serverSelectionTimeoutMS: config.mongo.serverSelectionTimeoutMS,
        autoIndex: config.mongo.autoIndex,
        maxPoolSize: 20,
        appName: 'weather-preparedness-api',
      });
      return mongoose.connection;
    } catch (err) {
      const hint = diagnoseConnectionError(err);
      logger.error(`MongoDB connection attempt ${attempt} failed: ${scrubSecrets(err.message)}`);
      if (isSrvDnsError(err) && attempt < maxRetries) {
        const used = useFallbackDns();
        if (used) {
          logger.warn(`Default DNS refused the SRV lookup. Retrying now with public DNS (${used.join(', ')}).`);
          continue;
        }
      }
      if (attempt >= maxRetries) {
        const fatal = new Error(`MongoDB connection failed after ${attempt} attempts. ${hint}`);
        fatal.code = 'MONGO_CONNECT_FAILED';
        throw fatal;
      }
      const delay = Math.min(1000 * 2 ** (attempt - 1), 30000);
      logger.warn(`${hint} Retrying in ${delay / 1000}s...`);
      await sleep(delay);
    }
  }
}

/**
 * Create every model's indexes (including 2dsphere). Uses createIndexes,
 * which only adds missing indexes and never drops existing ones.
 */
export async function ensureIndexes() {
  const results = [];
  for (const name of mongoose.modelNames()) {
    const model = mongoose.model(name);
    await model.createCollection().catch((e) => {
      if (e.codeName !== 'NamespaceExists') throw e;
    });
    await model.createIndexes();
    const idx = await model.collection.indexes();
    results.push({ model: name, collection: model.collection.name, indexes: idx.map((i) => i.name) });
  }
  return results;
}

export function dbStatus() {
  const c = mongoose.connection;
  return {
    state: STATES[c.readyState] || 'unknown',
    connected: c.readyState === 1,
    host: clusterLabel(),
    name: c.name || config.mongo.dbName,
  };
}

export async function disconnectDB() {
  shuttingDown = true;
  await mongoose.connection.close(false);
  logger.info('MongoDB connection closed');
}

/** Register SIGINT/SIGTERM handlers that close the HTTP server, then Mongo. */
export function registerShutdown(server) {
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    logger.info(`${signal} received: shutting down gracefully`);
    const force = setTimeout(() => {
      logger.error('Forced shutdown after 10s timeout');
      process.exit(1);
    }, 10000);
    force.unref();
    try {
      if (server) await new Promise((res) => server.close(() => res()));
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      logger.error(`Error during shutdown: ${err.message}`);
      process.exit(1);
    }
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}
