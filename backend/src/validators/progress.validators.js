import { z } from 'zod';
import { hazard, objectId, pagination } from './common.js';

export const listQuery = { query: z.object({ hazard: hazard.optional() }).strip() };

export const summaryQuery = {
  query: z
    .object({
      // comma-separated hazards to score against; defaults to home-location hazards, then all
      hazards: z
        .string()
        .trim()
        .max(200)
        .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean))
        .pipe(z.array(hazard).max(6))
        .optional(),
    })
    .strip(),
};

export const toggleItem = {
  params: z.object({ checklistId: objectId, itemKey: z.string().min(1).max(60) }),
  body: z.object({ completed: z.boolean(), locationId: objectId.optional() }).strict(),
};

export const setItems = {
  params: z.object({ checklistId: objectId }),
  body: z
    .object({ completedItemKeys: z.array(z.string().min(1).max(60)).max(200), locationId: objectId.optional() })
    .strict(),
};

export const checklistParam = { params: z.object({ checklistId: objectId }) };

export const activityQuery = { query: z.object({ ...pagination }).strip() };
