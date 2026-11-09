import { z } from 'zod';

const lat = z.coerce.number().min(-90).max(90);
const lon = z.coerce.number().min(-180).max(180);

export const point = { query: z.object({ lat, lon, days: z.coerce.number().int().min(1).max(16).optional() }).strip() };
export const byCode = {
  params: z.object({ code: z.string().trim().regex(/^IN(-[A-Za-z0-9-]{2,60})?$/, 'Invalid location code') }),
  query: z.object({ days: z.coerce.number().int().min(1).max(16).optional() }).strip(),
};
