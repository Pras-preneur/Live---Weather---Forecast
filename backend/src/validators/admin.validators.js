import { z } from 'zod';
import { objectId, role, qBool, pagination } from './common.js';

export const listUsers = {
  query: z
    .object({ q: z.string().trim().min(1).max(80).optional(), role: role.optional(), isActive: qBool.optional(), ...pagination })
    .strip(),
};

export const userIdParam = { params: z.object({ id: objectId }) };

export const changeRole = { params: z.object({ id: objectId }), body: z.object({ role }).strict() };

export const changeStatus = { params: z.object({ id: objectId }), body: z.object({ isActive: z.boolean() }).strict() };

export const auditList = {
  query: z
    .object({
      entityType: z.enum(['Checklist', 'Resource', 'User', 'Location', 'ModelMetadata']).optional(),
      entityId: objectId.optional(),
      action: z.enum(['create', 'update', 'delete', 'verify', 'role_change', 'seed']).optional(),
      actor: objectId.optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      ...pagination,
    })
    .strip(),
};
