import { z } from 'zod';
import { hazard, resourceCategory, verificationStatus, stateCode, qBool, pagination, objectId } from './common.js';

export const list = {
  query: z
    .object({
      category: resourceCategory.optional(),
      state: stateCode.optional(),
      hazard: hazard.optional(),
      verified: qBool.optional(),
      includeUnverified: qBool.optional(),
      q: z.string().trim().min(1).max(80).optional(),
      ...pagination,
    })
    .strip(),
};

export const slugParam = { params: z.object({ slug: z.string().trim().regex(/^[a-z0-9-]{2,80}$/) }) };

// ---------- admin ----------
const base = {
  title: z.string().trim().min(3).max(150),
  titleHi: z.string().trim().max(150).optional(),
  description: z.string().trim().max(500).optional(),
  category: resourceCategory,
  organization: z.string().trim().max(150).optional(),
  url: z.string().trim().url().regex(/^https:\/\//i, 'URL must use https://').max(500).optional(),
  phone: z.string().trim().regex(/^[\d+\-\s()]{3,20}$/, 'Invalid phone').optional(),
  scope: z.enum(['national', 'state', 'district']).default('national'),
  stateCode: stateCode.optional(),
  hazards: z.array(hazard).max(6).default([]),
  priority: z.coerce.number().int().min(0).max(1000).default(100),
  isActive: z.boolean().default(true),
};

const scopeRule = (b) => b.scope === 'national' || !!b.stateCode;
const contactRule = (b) => !!(b.url || b.phone);

export const adminList = {
  query: z
    .object({
      category: resourceCategory.optional(),
      verificationStatus: verificationStatus.optional(),
      isActive: qBool.optional(),
      q: z.string().trim().min(1).max(80).optional(),
      ...pagination,
    })
    .strip(),
};

export const create = {
  body: z
    .object({ slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,80}$/).optional(), ...base })
    .strict()
    .refine(scopeRule, { message: 'stateCode is required for state/district scope', path: ['stateCode'] })
    .refine(contactRule, { message: 'Provide a url or a phone number', path: ['url'] }),
};

export const update = {
  params: z.object({ id: objectId }),
  body: z
    .object(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v.optional()])))
    .strict()
    .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
};

export const verify = {
  params: z.object({ id: objectId }),
  body: z.object({ status: verificationStatus, note: z.string().trim().max(300).optional() }).strict(),
};

export const remove = { params: z.object({ id: objectId }), query: z.object({ hard: qBool.optional() }).strip() };
