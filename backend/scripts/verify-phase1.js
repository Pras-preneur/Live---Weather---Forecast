#!/usr/bin/env node
/**
 * Phase 1 final check: connect, ensure indexes, then report the masked
 * cluster host, database name, every collection with document count and
 * index names. Prints no credentials.
 */
import mongoose from 'mongoose';
import config from '../src/config/env.js';
import { connectDB, disconnectDB, ensureIndexes, clusterLabel } from '../src/config/db.js';
import '../src/models/index.js';

try {
  await connectDB({ maxRetries: 3 });
  await ensureIndexes();
  const db = mongoose.connection.db;
  const cols = (await db.listCollections().toArray()).map((c) => c.name).sort();

  console.log('\n================ Phase 1 verification ================');
  console.log(`Env file(s)    : ${config.loadedEnvFiles.join(', ') || '(process env only)'}`);
  console.log(`URI variable   : ${config.mongo.uriKey}`);
  console.log(`Cluster (mask) : ${clusterLabel()}`);
  console.log(`Database       : ${db.databaseName} (from ${config.mongo.dbNameSource})`);
  console.log(`Collections    : ${cols.length}`);
  for (const name of cols) {
    const c = db.collection(name);
    const [count, idx] = await Promise.all([c.estimatedDocumentCount(), c.indexes()]);
    console.log(`  - ${name.padEnd(16)} docs=${String(count).padEnd(5)} indexes: ${idx.map((i) => i.name).join(', ')}`);
  }
  console.log('=======================================================\n');
  await disconnectDB();
  process.exit(0);
} catch (err) {
  console.error(`Verification failed: ${err.message}`);
  process.exit(1);
}
