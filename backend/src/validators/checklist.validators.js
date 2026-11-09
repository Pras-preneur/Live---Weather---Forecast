import { z } from 'zod';
import { HAZARDS, RISK_LEVELS } from '../models/constants.js';
import { hazard, phase, priority, objectId, qBool, pagination } from './common.js';

/** "flood:High,heatwave:Moderate" -> [{hazard:'flood', level:'High'}, ...] */
export const riskParam = z
  .string()
  .trim()
  .max(300)
  .transform((s, ctx) => {
    const out = [];
    for (const part of s.split(',').map((p) => p.trim()).filter(Boolean)) {
      const [h, lvl] = part.split(':').map((x) => x.trim());
      const level = RISK_LEVELS.find((r) => r.toLowerCase() === String(lvl).toLowerCase());
      if (!HAZARDS.includes(h) || !level) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Invalid risk "${part}" (use hazard:Level, e.g. flood:High)` });
        return z.NEVER;
      }
      out.push({ hazard: h, level });
    }
    return out;
  });

export const list = {
  query: z
    .object({
      hazard: hazard.optional(),
      phase: phase.optional(),
      risk: riskParam.optional(),
    })
    .strip(),
};

export const hazardParam = { params: z.object({ hazard }) };
export const hazardPhaseParams = { params: z.object({ hazard, phase }) };

export const exportQuery = {
  params: z.object({ hazard }),
  query: z.object({ format: z.enum(['md', 'csv', 'json', 'txt']).default('md'), lang: z.enum(['en', 'hi']).optional() }).strip(),
};

// ---------- admin ----------
const itemInput = z
  .object({
    key: z.string().trim().regex(/^[a-z0-9_-]{3,60}$/, 'key: 3-60 chars a-z 0-9 _ -').optional(),
    text: z.string().trim().min(3).max(400),
    textHi: z.string().trim().max(400).optional(),
    priority: priority.default('medium'),
    order: z.coerce.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const adminList = {
  query: z
    .object({ hazard: hazard.optional(), phase: phase.optional(), isActive: qBool.optional(), ...pagination })
    .strip(),
};

export const create = {
  body: z
    .object({
      hazard,
      phase,
      title: z.string().trim().min(3).max(120),
      titleHi: z.string().trim().max(120).optional(),
      description: z.string().trim().max(500).optional(),
      source: z.string().trim().max(200).optional(),
      items: z.array(itemInput).max(100).default([]),
      isActive: z.boolean().default(true),
    })
    .strict(),
};

export const update = {
  params: z.object({ id: objectId }),
  body: z
    .object({
      title: z.string().trim().min(3).max(120).optional(),
      titleHi: z.string().trim().max(120).optional(),
      description: z.string().trim().max(500).optional(),
      source: z.string().trim().max(200).optional(),
      items: z.array(itemInput).max(100).optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
};

export const idParam = { params: z.object({ id: objectId }) };

export const remove = { params: z.object({ id: objectId }), query: z.object({ hard: qBool.optional() }).strip() };

export const addItem = { params: z.object({ id: objectId }), body: itemInput };

export const updateItem = {
  params: z.object({ id: objectId, key: z.string().min(1).max(60) }),
  body: itemInput
    .omit({ key: true })
    .partial()
    .strict()
    .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
};

export const itemParams = { params: z.object({ id: objectId, key: z.string().min(1).max(60) }) };
