#!/usr/bin/env node
/**
 * Idempotent seed: safe to run any number of times.
 *  - upserts by natural keys (location.code, checklist hazard+phase, resource.slug)
 *  - never deletes or duplicates; existing admin edits to checklists/resources are
 *    preserved (seed values are applied with $setOnInsert unless --force)
 *  - creates all indexes (incl. 2dsphere) first
 *  - optional first admin from ADMIN_EMAIL / ADMIN_PASSWORD
 *
 *   npm run seed            # insert missing data only
 *   npm run seed -- --force # also overwrite checklist/resource content with seed values
 */
import bcrypt from 'bcryptjs';
import config from '../config/env.js';
import { connectDB, disconnectDB, ensureIndexes } from '../config/db.js';
import { Location, Checklist, Resource, User, AuditLog } from '../models/index.js';
import { buildLocationDocs } from './data/locations.js';
import { buildChecklistDocs } from './data/checklists.js';
import { buildResourceDocs } from './data/resources.js';
import logger from '../utils/logger.js';

const force = process.argv.includes('--force');

function summarize(label, res) {
  const inserted = res.upsertedCount ?? 0;
  const modified = res.modifiedCount ?? 0;
  const matched = res.matchedCount ?? 0;
  logger.info(`${label.padEnd(10)} inserted=${inserted} updated=${modified} unchanged=${matched - modified}`);
  return { inserted, modified };
}

async function seedLocations() {
  // Locations are reference data: always keep them in sync with the seed file.
  const ops = buildLocationDocs().map((d) => ({
    updateOne: { filter: { code: d.code }, update: { $set: d }, upsert: true },
  }));
  return summarize('Locations', await Location.bulkWrite(ops, { ordered: false }));
}

async function seedChecklists() {
  const ops = buildChecklistDocs().map((d) => {
    const { hazard, phase, ...rest } = d;
    return {
      updateOne: {
        filter: { hazard, phase },
        update: force ? { $set: rest, $inc: { version: 1 } } : { $setOnInsert: { ...rest, version: 1 } },
        upsert: true,
      },
    };
  });
  return summarize('Checklists', await Checklist.bulkWrite(ops, { ordered: false }));
}

async function seedResources() {
  const ops = buildResourceDocs().map((d) => {
    const { slug, ...rest } = d;
    return {
      updateOne: { filter: { slug }, update: force ? { $set: rest } : { $setOnInsert: rest }, upsert: true },
    };
  });
  return summarize('Resources', await Resource.bulkWrite(ops, { ordered: false }));
}

async function seedAdmin() {
  const { email, password } = config.admin;
  if (!email || !password) {
    logger.info('Admin     skipped (set ADMIN_EMAIL and ADMIN_PASSWORD in .env to create the first admin)');
    return null;
  }
  if (password.length < 10) {
    logger.warn('Admin     skipped: ADMIN_PASSWORD must be at least 10 characters');
    return null;
  }
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    logger.info(`Admin     exists (${email}); role=${existing.role}; not modified`);
    return existing;
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await User.create({ name: 'Administrator', email, passwordHash, role: 'admin' });
  logger.info(`Admin     created (${email})`);
  return admin;
}

export async function runSeed() {
  await ensureIndexes();
  const loc = await seedLocations();
  const chk = await seedChecklists();
  const res = await seedResources();
  await seedAdmin();

  await AuditLog.create({
    actorEmail: 'system:seed',
    action: 'seed',
    entityType: 'Location',
    summary: `Seed run${force ? ' (--force)' : ''}: locations +${loc.inserted}/~${loc.modified}, checklists +${chk.inserted}/~${chk.modified}, resources +${res.inserted}/~${res.modified}`,
  });
}

// Run when executed directly
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.js')) {
  (async () => {
    try {
      await connectDB();
      await import('../models/index.js');
      await runSeed();
      logger.info('Seed complete');
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      logger.error(`Seed failed: ${err.message}`);
      process.exit(1);
    }
  })();
}
