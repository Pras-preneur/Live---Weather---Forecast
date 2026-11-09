/**
 * Admin update history. Writes never throw into the request: a failed audit
 * write is logged loudly but does not undo the admin's change.
 */
import AuditLog from '../models/AuditLog.js';
import ActivityLog from '../models/ActivityLog.js';
import logger from '../utils/logger.js';
import { clientInfo } from '../utils/http.js';

export { snapshot, changedFields } from '../utils/diff.js';

export async function audit(req, { action, entityType, entityId, summary, before, after }) {
  try {
    await AuditLog.create({
      actor: req.user?._id,
      actorEmail: req.user?.email,
      action,
      entityType,
      entityId,
      summary,
      before,
      after,
      ...clientInfo(req),
    });
  } catch (err) {
    logger.error(`Audit log write failed (${action} ${entityType} ${entityId}): ${err.message}`);
  }
}

export async function activity(userId, type, message, meta) {
  try {
    await ActivityLog.create({ user: userId, type, message, meta });
  } catch (err) {
    logger.warn(`Activity log write failed: ${err.message}`);
  }
}
