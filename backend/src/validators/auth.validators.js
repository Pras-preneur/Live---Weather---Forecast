import { z } from 'zod';
import { email, password, objectId, shortText } from './common.js';

export const register = { body: z.object({ name: shortText(80), email, password }).strict() };

export const login = { body: z.object({ email, password: z.string().min(1).max(128), remember: z.boolean().optional() }).strict() };

export const refresh = { body: z.object({ refreshToken: z.string().min(20).max(2000).optional() }).strip() };

export const forgotPassword = { body: z.object({ email }).strict() };

export const resetPassword = {
  body: z.object({ token: z.string().regex(/^[a-f\d]{64}$/i, 'Invalid reset token'), password }).strict(),
};

export const changePassword = {
  body: z
    .object({ currentPassword: z.string().min(1).max(128), newPassword: password })
    .strict()
    .refine((b) => b.currentPassword !== b.newPassword, { message: 'New password must differ', path: ['newPassword'] }),
};

export const updateMe = {
  body: z
    .object({
      name: shortText(80).optional(),
      profile: z
        .object({
          phone: z.string().trim().regex(/^\+?[\d\s-]{6,20}$/, 'Invalid phone').optional(),
          preferredLanguage: z.enum(['en', 'hi']).optional(),
          homeLocation: objectId.nullable().optional(),
          avatarUrl: z.string().trim().url().startsWith('https://').max(500).optional(),
        })
        .strict()
        .optional(),
    })
    .strict()
    .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
};

export const saveLocation = {
  body: z.object({ locationId: objectId, label: z.string().trim().max(60).optional() }).strict(),
};

export const locationIdParam = { params: z.object({ locationId: objectId }) };
