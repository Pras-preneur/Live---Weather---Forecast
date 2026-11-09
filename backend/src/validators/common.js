import { z } from 'zod';
import {
  HAZARDS, PHASES, PRIORITIES, RISK_LEVELS, ROLES, RESOURCE_CATEGORIES, VERIFICATION_STATUSES, LOCATION_TYPES,
} from '../models/constants.js';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const hazard = z.enum(HAZARDS);
export const phase = z.enum(PHASES);
export const priority = z.enum(PRIORITIES);
export const riskLevel = z.enum(RISK_LEVELS);
export const role = z.enum(ROLES);
export const resourceCategory = z.enum(RESOURCE_CATEGORIES);
export const verificationStatus = z.enum(VERIFICATION_STATUSES);
export const locationType = z.enum(LOCATION_TYPES);

/** Query-string boolean: "true"/"false"/"1"/"0". */
export const qBool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

export const pagination = {
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
};

/** "IN-KA", "KA", "ka" */
export const stateCode = z
  .string()
  .trim()
  .regex(/^(IN-)?[A-Za-z]{2}$/, 'State code like KA or IN-KA');

export const shortText = (max = 200) => z.string().trim().min(1).max(max);

export const email = z.string().trim().toLowerCase().email('Invalid email').max(254);

/** 8-128 chars, at least one letter and one digit. */
export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');
