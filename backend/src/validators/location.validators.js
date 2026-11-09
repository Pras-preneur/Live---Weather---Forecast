import { z } from 'zod';
import { hazard, locationType, pagination, stateCode } from './common.js';

export const list = {
  query: z
    .object({
      type: locationType.optional(),
      state: stateCode.optional(),
      hazard: hazard.optional(),
      q: z.string().trim().min(1).max(80).optional(),
      sort: z.enum(['name', '-name', 'type']).optional(),
      ...pagination,
    })
    .strip(),
};

export const search = {
  query: z
    .object({
      q: z.string().trim().min(2, 'Type at least 2 characters').max(80),
      type: locationType.optional(),
      limit: z.coerce.number().int().min(1).max(25).optional(),
    })
    .strip(),
};

export const nearest = {
  query: z
    .object({
      lat: z.coerce.number().min(-90).max(90),
      lon: z.coerce.number().min(-180).max(180),
      type: locationType.optional(),
      maxKm: z.coerce.number().positive().max(2000).optional(),
      limit: z.coerce.number().int().min(1).max(20).optional(),
    })
    .strip(),
};

export const codeParam = { params: z.object({ code: z.string().trim().min(2).max(80).regex(/^[A-Za-z0-9-]+$/) }) };

export const stateParam = { params: z.object({ code: stateCode }) };
