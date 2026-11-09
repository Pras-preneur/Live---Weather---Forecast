import mongoose from 'mongoose';
import UserProgress from '../models/UserProgress.js';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';
import { HAZARDS } from '../models/constants.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler, paginationMeta, parsePagination } from '../utils/http.js';
import { activity } from '../services/audit.service.js';
import { computeProgress, preparednessScore } from '../services/checklist.service.js';
import { activeChecklists } from './checklist.controller.js';

const toDTO = (p, checklist) => ({
  id: String(p._id),
  checklistId: String(p.checklist),
  hazard: p.hazard,
  phase: p.phase,
  title: checklist?.title,
  completedItemKeys: p.completedItems.map((i) => i.itemKey),
  completedItems: p.completedItems,
  totalItems: p.totalItems,
  percentComplete: p.percentComplete,
  checklistVersion: p.checklistVersion,
  outdated: checklist ? checklist.version !== p.checklistVersion : false,
  location: p.location,
  updatedAt: p.updatedAt,
});

async function findActiveChecklist(id) {
  const c = (await activeChecklists()).find((x) => String(x._id) === String(id));
  if (!c) throw ApiError.notFound('Checklist not found or inactive');
  return c;
}

/** Recompute totals after any change; also drops keys of items an admin removed. */
async function recompute(progressId, checklist) {
  const p = await UserProgress.findById(progressId);
  const stats = computeProgress(checklist, p.completedItems.map((i) => i.itemKey));
  const valid = new Set(stats.validKeys);
  p.completedItems = p.completedItems.filter((i) => valid.has(i.itemKey));
  p.totalItems = stats.totalItems;
  p.percentComplete = stats.percentComplete;
  p.checklistVersion = checklist.version;
  await p.save();
  return p;
}

async function ensureProgress(userId, checklist, locationId) {
  return UserProgress.findOneAndUpdate(
    { user: userId, checklist: checklist._id },
    {
      $setOnInsert: { hazard: checklist.hazard, phase: checklist.phase, checklistVersion: checklist.version },
      ...(locationId ? { $set: { location: locationId } } : {}),
    },
    { upsert: true, new: true },
  );
}

async function logCompletion(req, before, after, checklist) {
  if (before < 100 && after.percentComplete === 100) {
    await activity(req.user._id, 'checklist_complete', `Completed "${checklist.title}"`, {
      checklistId: String(checklist._id), hazard: checklist.hazard, phase: checklist.phase,
    });
  }
}

// ---------------------------------------------------------------- reads

export const list = asyncHandler(async (req, res) => {
  const filter = { user: req.user._id };
  if (req.query.hazard) filter.hazard = req.query.hazard;
  const [rows, checklists] = await Promise.all([
    UserProgress.find(filter).sort({ updatedAt: -1 }).lean(),
    activeChecklists(),
  ]);
  const byId = new Map(checklists.map((c) => [String(c._id), c]));
  ok(res, rows.map((p) => toDTO(p, byId.get(String(p.checklist)))));
});

/**
 * Preparedness score for the dashboard. Hazards scored: ?hazards=… >
 * the user's home-location hazards > all six.
 */
export const summary = asyncHandler(async (req, res) => {
  let hazards = req.query.hazards;
  let basis = 'query';
  if (!hazards?.length) {
    const u = await User.findById(req.user._id).populate('profile.homeLocation', 'hazardTags name').lean();
    const tags = u?.profile?.homeLocation?.hazardTags;
    if (tags?.length) {
      hazards = tags;
      basis = `home location (${u.profile.homeLocation.name})`;
    } else {
      hazards = HAZARDS;
      basis = 'all hazards';
    }
  }

  const checklists = (await activeChecklists()).filter((c) => hazards.includes(c.hazard));
  const progress = await UserProgress.find({ user: req.user._id, checklist: { $in: checklists.map((c) => c._id) } }).lean();
  const map = new Map(progress.map((p) => [String(p.checklist), p.completedItems.map((i) => i.itemKey)]));

  ok(res, {
    ...preparednessScore(checklists, map),
    hazards,
    basis,
    checklists: checklists.map((c) => {
      const s = computeProgress(c, map.get(String(c._id)) || []);
      return { checklistId: String(c._id), hazard: c.hazard, phase: c.phase, title: c.title, ...s, validKeys: undefined };
    }),
  });
});

export const activityFeed = asyncHandler(async (req, res) => {
  const pg = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { user: req.user._id };
  const [rows, total] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: -1 }).skip(pg.skip).limit(pg.limit).select('-__v -user').lean(),
    ActivityLog.countDocuments(filter),
  ]);
  ok(res, rows, paginationMeta(pg, total));
});

// ---------------------------------------------------------------- writes

/** PUT /progress/:checklistId/items/:itemKey  { completed: true|false } */
export const toggleItem = asyncHandler(async (req, res) => {
  const { checklistId, itemKey } = req.params;
  const { completed, locationId } = req.body;
  const checklist = await findActiveChecklist(checklistId);
  const item = checklist.items.find((i) => i.key === itemKey && i.isActive !== false);
  if (!item) throw ApiError.notFound(`Item ${itemKey} not found in this checklist`);

  const p = await ensureProgress(req.user._id, checklist, locationId);
  const before = p.percentComplete;

  if (completed) {
    // atomic, idempotent add
    await UserProgress.updateOne(
      { _id: p._id, 'completedItems.itemKey': { $ne: itemKey } },
      { $push: { completedItems: { itemKey, completedAt: new Date() } } },
    );
  } else {
    await UserProgress.updateOne({ _id: p._id }, { $pull: { completedItems: { itemKey } } });
  }

  const updated = await recompute(p._id, checklist);
  if (completed) {
    await activity(req.user._id, 'checklist_item', `Checked "${item.text.slice(0, 80)}"`, { checklistId, itemKey });
  }
  await logCompletion(req, before, updated, checklist);
  ok(res, toDTO(updated.toObject(), checklist));
});

/** PUT /progress/:checklistId  { completedItemKeys: [...] }  (bulk set, e.g. offline sync) */
export const setItems = asyncHandler(async (req, res) => {
  const { checklistId } = req.params;
  const { completedItemKeys, locationId } = req.body;
  const checklist = await findActiveChecklist(checklistId);
  const activeKeys = new Set(checklist.items.filter((i) => i.isActive !== false).map((i) => i.key));
  const unknown = completedItemKeys.filter((k) => !activeKeys.has(k));
  if (unknown.length) throw ApiError.badRequest('Unknown item keys', unknown.map((k) => ({ path: 'completedItemKeys', message: k })));

  const p = await ensureProgress(req.user._id, checklist, locationId);
  const before = p.percentComplete;
  const existing = new Map(p.completedItems.map((i) => [i.itemKey, i.completedAt]));
  p.completedItems = [...new Set(completedItemKeys)].map((k) => ({ itemKey: k, completedAt: existing.get(k) || new Date() }));
  await p.save();

  const updated = await recompute(p._id, checklist);
  await logCompletion(req, before, updated, checklist);
  ok(res, toDTO(updated.toObject(), checklist));
});

export const reset = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.checklistId)) throw ApiError.badRequest('Invalid id');
  const r = await UserProgress.deleteOne({ user: req.user._id, checklist: req.params.checklistId });
  ok(res, { reset: r.deletedCount === 1 });
});
