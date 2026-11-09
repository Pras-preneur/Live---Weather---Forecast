import mongoose from 'mongoose';
import { dbStatus } from '../config/db.js';
import config from '../config/env.js';

const startedAt = new Date();
const VERSION = process.env.npm_package_version || '0.1.0';

/**
 * GET /api/v1/health
 * Reports API and database status. Never includes credentials or the URI.
 * Returns 503 when the database is not connected so load balancers and
 * docker healthchecks can react.
 */
export async function health(_req, res) {
  const db = dbStatus();
  let pingMs = null;
  if (db.connected) {
    const t0 = Date.now();
    try {
      await mongoose.connection.db.admin().ping();
      pingMs = Date.now() - t0;
    } catch {
      db.connected = false;
      db.state = 'unreachable';
    }
  }

  const healthy = db.connected;
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    data: {
      status: healthy ? 'ok' : 'degraded',
      service: 'weather-preparedness-api',
      version: VERSION,
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      startedAt: startedAt.toISOString(),
      timestamp: new Date().toISOString(),
      database: { ...db, pingMs },
    },
  });
}
