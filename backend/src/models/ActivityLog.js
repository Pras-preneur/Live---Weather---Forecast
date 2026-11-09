import mongoose from 'mongoose';

/** User-facing activity feed (dashboard "recent activity"). Auto-expires after 180 days. */
const activityLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['login', 'register', 'checklist_item', 'checklist_complete', 'location_saved', 'analysis_viewed', 'password_reset'],
      required: true,
    },
    message: { type: String, trim: true, maxlength: 200 },
    meta: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activityLogSchema.index({ user: 1, createdAt: -1 });
activityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180, name: 'ttl_180d' });

export default mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema);
