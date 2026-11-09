import Checklist from '../models/Checklist.js';
import { ApiError, ok } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/http.js';
import cache from '../services/cache.service.js';
import { prioritizeChecklists, exportChecklists } from '../services/checklist.service.js';

export const CHECKLIST_CACHE_PREFIX = 'checklists:';
const TTL = 10 * 60;
const PROJECTION = '-__v -updatedBy';

const HAZARD_LABEL = {
  flood: 'Flood',
  heavy_rainfall: 'Heavy Rainfall',
  cyclone: 'Cyclone',
  heatwave: 'Heatwave',
  drought: 'Drought',
  landslide: 'Landslide',
};

/** All active checklists (cached; invalidated by admin edits). */
export const activeChecklists = () =>
  cache.wrap(`${CHECKLIST_CACHE_PREFIX}active`, TTL, () =>
    Checklist.find({ isActive: true }).select(PROJECTION).sort({ hazard: 1, phase: 1 }).lean(),
  );

/**
 * GET /checklists?hazard=&phase=&risk=flood:High,heatwave:Moderate
 * Always returns hazard groups ordered by risk (unknown risk last), with
 * phases Before -> During -> After and items critical-first.
 */
export const list = asyncHandler(async (req, res) => {
  const { hazard, phase, risk = [] } = req.query;
  let rows = await activeChecklists();
  if (hazard) rows = rows.filter((c) => c.hazard === hazard);
  if (phase) rows = rows.filter((c) => c.phase === phase);
  const groups = prioritizeChecklists(rows, risk);
  ok(res, groups, { hazards: groups.length, checklists: rows.length, prioritizedBy: risk.length ? risk : null });
});

export const byHazard = asyncHandler(async (req, res) => {
  const rows = (await activeChecklists()).filter((c) => c.hazard === req.params.hazard);
  if (!rows.length) throw ApiError.notFound(`No checklists for ${req.params.hazard}`);
  const [group] = prioritizeChecklists(rows, []);
  ok(res, { ...group, label: HAZARD_LABEL[group.hazard] });
});

export const byHazardPhase = asyncHandler(async (req, res) => {
  const { hazard, phase } = req.params;
  const c = (await activeChecklists()).find((x) => x.hazard === hazard && x.phase === phase);
  if (!c) throw ApiError.notFound(`No ${phase} checklist for ${hazard}`);
  const [group] = prioritizeChecklists([c], []);
  ok(res, group.checklists[0]);
});

const MIME = { md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', json: 'application/json' };

/** GET /checklists/:hazard/export?format=md|txt|csv|json  -> file download */
export const exportHazard = asyncHandler(async (req, res) => {
  const { hazard } = req.params;
  const { format, lang } = req.query;
  const rows = (await activeChecklists()).filter((c) => c.hazard === hazard);
  if (!rows.length) throw ApiError.notFound(`No checklists for ${hazard}`);

  const body = exportChecklists(HAZARD_LABEL[hazard], rows, format, lang);
  res.setHeader('Content-Type', `${MIME[format]}; charset=utf-8`);
  res.setHeader('Content-Disposition', `attachment; filename="${hazard}-checklist.${format}"`);
  res.send(format === 'csv' ? `﻿${body}` : body); // BOM so Excel reads UTF-8 (Hindi) correctly
});
