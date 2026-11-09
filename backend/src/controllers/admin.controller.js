/**
 * Admin operations. Every mutation writes an AuditLog entry with
 * before/after snapshots, and checklist edits bump `version`.
 */
import crypto from 'node:crypto';
import Checklist from '../models/Checklist.js';
import Resource from '../models/Resource.js';
import User from '../models/User.js';
import UserProgress from '../models/UserProgress.js';
import AuditLog from '../models/AuditLog.js';
import Location from '../models/Location.js';
import ModelMetadata from '../models/ModelMetadata.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler, escapeRegex, normalizeStateCode, paginationMeta, parsePagination } from '../utils/http.js';
import cache from '../services/cache.service.js';
import { audit, snapshot, changedFields } from '../services/audit.service.js';
import { CHECKLIST_CACHE_PREFIX } from './checklist.controller.js';
import { slugify } from '../seeds/data/locations.js';

const invalidateChecklists = () => cache.delPrefix(CHECKLIST_CACHE_PREFIX);

/** Give new items a stable key and a sequential order. */
function normalizeItems(hazard, phase, items, existing = []) {
  const used = new Set(existing.map((i) => i.key));
  return items.map((it, idx) => {
    let key = it.key;
    if (!key) {
      do key = `${hazard}-${phase}-${crypto.randomBytes(3).toString('hex')}`;
      while (used.has(key));
    }
    used.add(key);
    return { ...it, key, order: it.order ?? idx + 1, isActive: it.isActive ?? true };
  });
}

function assertUniqueKeys(items) {
  const keys = items.map((i) => i.key);
  const dup = keys.find((k, i) => keys.indexOf(k) !== i);
  if (dup) throw ApiError.badRequest(`Duplicate item key "${dup}"`);
}

async function loadChecklist(id) {
  const c = await Checklist.findById(id);
  if (!c) throw ApiError.notFound('Checklist not found');
  return c;
}

/** Save a checklist change: bump version, audit, invalidate cache. */
async function commitChecklist(req, c, before, summary) {
  c.version += 1;
  c.updatedBy = req.user._id;
  await c.save();
  invalidateChecklists();
  const after = snapshot(c);
  await audit(req, {
    action: 'update', entityType: 'Checklist', entityId: c._id,
    summary: `${summary} (v${before.version} -> v${c.version}; changed: ${changedFields(before, after).join(', ')})`,
    before, after,
  });
  return c;
}

// ======================================================= checklists

export const listChecklists = asyncHandler(async (req, res) => {
  const { hazard, phase, isActive } = req.query;
  const pg = parsePagination(req.query, { defaultLimit: 50 });
  const filter = {};
  if (hazard) filter.hazard = hazard;
  if (phase) filter.phase = phase;
  if (isActive !== undefined) filter.isActive = isActive;
  const [rows, total] = await Promise.all([
    Checklist.find(filter).populate('updatedBy', 'name email').sort({ hazard: 1, phase: 1 }).skip(pg.skip).limit(pg.limit).lean(),
    Checklist.countDocuments(filter),
  ]);
  ok(res, rows, paginationMeta(pg, total));
});

export const getChecklist = asyncHandler(async (req, res) => {
  const c = await Checklist.findById(req.params.id).populate('updatedBy', 'name email').lean();
  if (!c) throw ApiError.notFound('Checklist not found');
  ok(res, c);
});

export const createChecklist = asyncHandler(async (req, res) => {
  const { hazard, phase, items, ...rest } = req.body;
  if (await Checklist.exists({ hazard, phase })) {
    throw ApiError.conflict(`A ${phase} checklist for ${hazard} already exists; edit it instead`);
  }
  const normalized = normalizeItems(hazard, phase, items);
  assertUniqueKeys(normalized);
  const c = await Checklist.create({ hazard, phase, ...rest, items: normalized, version: 1, updatedBy: req.user._id });
  invalidateChecklists();
  await audit(req, { action: 'create', entityType: 'Checklist', entityId: c._id, summary: `Created ${hazard}/${phase} checklist`, after: snapshot(c) });
  ok(res, c, undefined, 201);
});

export const updateChecklist = asyncHandler(async (req, res) => {
  const c = await loadChecklist(req.params.id);
  const before = snapshot(c);
  const { items, ...fields } = req.body;
  Object.assign(c, fields);
  if (items) {
    const normalized = normalizeItems(c.hazard, c.phase, items, c.items);
    assertUniqueKeys(normalized);
    c.items = normalized;
  }
  ok(res, await commitChecklist(req, c, before, `Updated ${c.hazard}/${c.phase} checklist`));
});

/** Soft delete (isActive=false) by default; ?hard=true removes it and its user progress. */
export const deleteChecklist = asyncHandler(async (req, res) => {
  const c = await loadChecklist(req.params.id);
  const before = snapshot(c);
  if (req.query.hard) {
    await Promise.all([c.deleteOne(), UserProgress.deleteMany({ checklist: c._id })]);
    invalidateChecklists();
    await audit(req, { action: 'delete', entityType: 'Checklist', entityId: c._id, summary: `Permanently deleted ${c.hazard}/${c.phase} checklist`, before });
    return ok(res, { deleted: true, hard: true });
  }
  c.isActive = false;
  await commitChecklist(req, c, before, `Deactivated ${c.hazard}/${c.phase} checklist`);
  return ok(res, { deleted: true, hard: false });
});

export const addItem = asyncHandler(async (req, res) => {
  const c = await loadChecklist(req.params.id);
  const before = snapshot(c);
  const [item] = normalizeItems(c.hazard, c.phase, [{ ...req.body, order: req.body.order ?? c.items.length + 1 }], c.items);
  if (c.items.some((i) => i.key === item.key)) throw ApiError.conflict(`Item key "${item.key}" already exists`);
  c.items.push(item);
  ok(res, await commitChecklist(req, c, before, `Added item "${item.key}"`), undefined, 201);
});

export const updateItem = asyncHandler(async (req, res) => {
  const c = await loadChecklist(req.params.id);
  const before = snapshot(c);
  const item = c.items.find((i) => i.key === req.params.key);
  if (!item) throw ApiError.notFound(`Item "${req.params.key}" not found`);
  Object.assign(item, req.body);
  ok(res, await commitChecklist(req, c, before, `Edited item "${item.key}"`));
});

/** Removing an item: users' progress for that key is dropped on their next recompute. */
export const removeItem = asyncHandler(async (req, res) => {
  const c = await loadChecklist(req.params.id);
  const before = snapshot(c);
  const idx = c.items.findIndex((i) => i.key === req.params.key);
  if (idx === -1) throw ApiError.notFound(`Item "${req.params.key}" not found`);
  c.items.splice(idx, 1);
  ok(res, await commitChecklist(req, c, before, `Removed item "${req.params.key}"`));
});

// ======================================================= resources

export const listResources = asyncHandler(async (req, res) => {
  const { category, verificationStatus, isActive, q } = req.query;
  const pg = parsePagination(req.query, { defaultLimit: 50 });
  const filter = {};
  if (category) filter.category = category;
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (isActive !== undefined) filter.isActive = isActive;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: rx }, { organization: rx }, { url: rx }, { slug: rx }];
  }
  const [rows, total] = await Promise.all([
    Resource.find(filter).sort({ priority: 1, title: 1 }).skip(pg.skip).limit(pg.limit).lean(),
    Resource.countDocuments(filter),
  ]);
  ok(res, rows, paginationMeta(pg, total));
});

/** New resources start as "pending" until an admin verifies them. */
export const createResource = asyncHandler(async (req, res) => {
  const body = { ...req.body };
  body.slug = body.slug || slugify(body.title);
  if (body.stateCode) body.stateCode = normalizeStateCode(body.stateCode);
  if (await Resource.exists({ slug: body.slug })) throw ApiError.conflict(`Slug "${body.slug}" is already used`);
  const r = await Resource.create({ ...body, verified: false, verificationStatus: 'pending' });
  await audit(req, { action: 'create', entityType: 'Resource', entityId: r._id, summary: `Created resource "${r.title}"`, after: snapshot(r) });
  ok(res, r, undefined, 201);
});

/** Changing the URL or phone resets verification, since the new target is unchecked. */
export const updateResource = asyncHandler(async (req, res) => {
  const r = await Resource.findById(req.params.id);
  if (!r) throw ApiError.notFound('Resource not found');
  const before = snapshot(r);
  const body = { ...req.body };
  if (body.stateCode) body.stateCode = normalizeStateCode(body.stateCode);
  const contactChanged = (body.url !== undefined && body.url !== r.url) || (body.phone !== undefined && body.phone !== r.phone);
  Object.assign(r, body);
  if (r.scope !== 'national' && !r.stateCode) throw ApiError.badRequest('stateCode is required for state/district scope');
  if (!r.url && !r.phone) throw ApiError.badRequest('A resource needs a url or a phone number');
  if (contactChanged) {
    r.verified = false;
    r.verificationStatus = 'pending';
    r.verificationNote = 'Contact details changed; re-verification required.';
  }
  await r.save();
  const after = snapshot(r);
  await audit(req, {
    action: 'update', entityType: 'Resource', entityId: r._id,
    summary: `Updated "${r.title}" (changed: ${changedFields(before, after).join(', ')})${contactChanged ? ' - verification reset' : ''}`,
    before, after,
  });
  ok(res, r);
});

export const verifyResource = asyncHandler(async (req, res) => {
  const r = await Resource.findById(req.params.id);
  if (!r) throw ApiError.notFound('Resource not found');
  const before = snapshot(r);
  const { status, note } = req.body;
  r.verificationStatus = status;
  r.verified = status === 'verified';
  r.verificationNote = note;
  r.verifiedBy = req.user.email;
  r.lastVerifiedAt = new Date();
  await r.save();
  await audit(req, { action: 'verify', entityType: 'Resource', entityId: r._id, summary: `Marked "${r.title}" as ${status}`, before, after: snapshot(r) });
  ok(res, r);
});

export const deleteResource = asyncHandler(async (req, res) => {
  const r = await Resource.findById(req.params.id);
  if (!r) throw ApiError.notFound('Resource not found');
  const before = snapshot(r);
  if (req.query.hard) {
    await r.deleteOne();
    await audit(req, { action: 'delete', entityType: 'Resource', entityId: r._id, summary: `Permanently deleted "${r.title}"`, before });
    return ok(res, { deleted: true, hard: true });
  }
  r.isActive = false;
  await r.save();
  await audit(req, { action: 'delete', entityType: 'Resource', entityId: r._id, summary: `Deactivated "${r.title}"`, before, after: snapshot(r) });
  return ok(res, { deleted: true, hard: false });
});

// ======================================================= audit log

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { entityType, entityId, action, actor, from, to } = req.query;
  const pg = parsePagination(req.query, { defaultLimit: 30 });
  const filter = {};
  if (entityType) filter.entityType = entityType;
  if (entityId) filter.entityId = entityId;
  if (action) filter.action = action;
  if (actor) filter.actor = actor;
  if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const [rows, total] = await Promise.all([
    AuditLog.find(filter).populate('actor', 'name email').sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(),
    AuditLog.countDocuments(filter),
  ]);
  ok(res, rows, paginationMeta(pg, total));
});

// ======================================================= users & roles

export const listUsers = asyncHandler(async (req, res) => {
  const { q, role, isActive } = req.query;
  const pg = parsePagination(req.query, { defaultLimit: 25 });
  const filter = {};
  if (role) filter.role = role;
  if (isActive !== undefined) filter.isActive = isActive;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const [rows, total] = await Promise.all([
    User.find(filter).select('name email role isActive lastLoginAt createdAt').sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).lean(),
    User.countDocuments(filter),
  ]);
  ok(res, rows, paginationMeta(pg, total));
});

async function assertAnotherAdmin(excludeId) {
  const others = await User.countDocuments({ role: 'admin', isActive: true, _id: { $ne: excludeId } });
  if (!others) throw ApiError.badRequest('At least one active admin must remain');
}

/** Role changes bump tokenVersion so the user's tokens re-issue with the new role. */
export const changeRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (id === req.user.id) throw ApiError.badRequest('You cannot change your own role');
  const user = await User.findById(id).select('+tokenVersion');
  if (!user) throw ApiError.notFound('User not found');
  if (user.role === req.body.role) return ok(res, user.toJSON());
  if (user.role === 'admin') await assertAnotherAdmin(user._id);

  const before = { role: user.role };
  user.role = req.body.role;
  user.tokenVersion += 1;
  await user.save();
  await audit(req, { action: 'role_change', entityType: 'User', entityId: user._id, summary: `${user.email}: ${before.role} -> ${user.role}`, before, after: { role: user.role } });
  return ok(res, user.toJSON());
});

export const changeStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (id === req.user.id) throw ApiError.badRequest('You cannot deactivate your own account');
  const user = await User.findById(id).select('+tokenVersion +sessions');
  if (!user) throw ApiError.notFound('User not found');
  if (!req.body.isActive && user.role === 'admin') await assertAnotherAdmin(user._id);

  const before = { isActive: user.isActive };
  user.isActive = req.body.isActive;
  if (!user.isActive) {
    user.tokenVersion += 1;
    user.sessions = [];
  }
  await user.save();
  await audit(req, { action: 'update', entityType: 'User', entityId: user._id, summary: `${user.email}: ${user.isActive ? 'activated' : 'deactivated'}`, before, after: { isActive: user.isActive } });
  ok(res, user.toJSON());
});

// ======================================================= stats

export const stats = asyncHandler(async (_req, res) => {
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [users, admins, activeUsers7d, checklists, items, resources, pending, progress, audits7d, locations, models] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: 'admin' }),
    User.countDocuments({ lastLoginAt: { $gte: weekAgo } }),
    Checklist.countDocuments({ isActive: true }),
    Checklist.aggregate([{ $match: { isActive: true } }, { $project: { n: { $size: '$items' } } }, { $group: { _id: null, n: { $sum: '$n' } } }]),
    Resource.countDocuments({ isActive: true }),
    Resource.countDocuments({ isActive: true, verificationStatus: { $ne: 'verified' } }),
    UserProgress.countDocuments(),
    AuditLog.countDocuments({ createdAt: { $gte: weekAgo } }),
    Location.aggregate([{ $group: { _id: '$type', n: { $sum: 1 } } }]),
    ModelMetadata.countDocuments({ isActive: true }),
  ]);
  ok(res, {
    users: { total: users, admins, activeLast7Days: activeUsers7d },
    checklists: { active: checklists, items: items[0]?.n || 0 },
    resources: { active: resources, needingVerification: pending },
    progressRecords: progress,
    auditEntriesLast7Days: audits7d,
    locations: Object.fromEntries(locations.map((l) => [l._id, l.n])),
    activeModels: models,
    cache: cache.stats(),
  });
});
