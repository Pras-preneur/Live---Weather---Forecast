import mongoose from 'mongoose';

/** Admin update history: who changed what, when, with before/after snapshots. */
const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorEmail: { type: String, trim: true },
    action: { type: String, enum: ['create', 'update', 'delete', 'verify', 'role_change', 'seed'], required: true },
    entityType: { type: String, enum: ['Checklist', 'Resource', 'User', 'Location', 'ModelMetadata'], required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId },
    summary: { type: String, trim: true, maxlength: 300 },
    before: mongoose.Schema.Types.Mixed,
    after: mongoose.Schema.Types.Mixed,
    ip: String,
    userAgent: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });

export default mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
