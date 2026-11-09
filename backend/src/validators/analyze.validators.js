import { z } from 'zod';

const lat = z.coerce.number().min(-90).max(90);
const lon = z.coerce.number().min(-180).max(180);
const code = z.string().trim().regex(/^IN(-[A-Za-z0-9-]{2,60})?$/, 'Invalid location code');

export const analyze = {
  body: z
    .object({ locationCode: code.optional(), lat: lat.optional(), lon: lon.optional() })
    .strict()
    .refine((b) => b.locationCode || (b.lat !== undefined && b.lon !== undefined), { message: 'Provide locationCode, or both lat and lon' })
    .refine((b) => !(b.locationCode && (b.lat !== undefined || b.lon !== undefined)), { message: 'Provide either locationCode or lat/lon, not both' }),
};

export const explain = {
  body: z
    .object({ locationCode: code.optional(), lat: lat.optional(), lon: lon.optional(), language: z.enum(['en', 'hi']).optional() })
    .strict()
    .refine((b) => b.locationCode || (b.lat !== undefined && b.lon !== undefined), { message: 'Provide locationCode, or both lat and lon' })
    .refine((b) => !(b.locationCode && (b.lat !== undefined || b.lon !== undefined)), { message: 'Provide either locationCode or lat/lon, not both' }),
};
