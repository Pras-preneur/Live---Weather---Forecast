/**
 * Entry point: load .env -> connect MongoDB -> register models -> create
 * indexes -> start HTTP server. The server does not listen until the DB is up.
 */
import config from './config/env.js';
import { connectDB, ensureIndexes, registerShutdown } from './config/db.js';
import './models/index.js';
import { createApp } from './app.js';
import logger from './utils/logger.js';

async function start() {
  logger.info(
    `Env loaded from: ${config.loadedEnvFiles.join(', ') || 'process environment only'}` +
      (config.mongo.uriKey ? ` | Mongo URI variable: ${config.mongo.uriKey}` : '') +
      ` | DB name: ${config.mongo.dbName} (${config.mongo.dbNameSource})`,
  );

  if (!config.jwt.secret || !config.jwt.refreshSecret) {
    throw new Error('JWT_SECRET / JWT_REFRESH_SECRET are missing. Run "npm run env:ensure" to append generated secrets to your .env.');
  }
  if (config.jwt.secret === config.jwt.refreshSecret) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different values.');
  }

  await connectDB();

  const indexes = await ensureIndexes();
  logger.info(`Indexes ensured for ${indexes.length} collections`);

  const app = createApp();
  const server = app.listen(config.port, () =>
    logger.info(`API listening on http://localhost:${config.port}  (health: /api/v1/health)`),
  );
  registerShutdown(server);
}

process.on('unhandledRejection', (err) => logger.error(`Unhandled rejection: ${err?.message || err}`));

start().catch((err) => {
  logger.error(err.message);
  process.exit(1);
});
