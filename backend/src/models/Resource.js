import mongoose from 'mongoose';
import { HAZARDS, RESOURCE_CATEGORIES, VERIFICATION_STATUSES } from './constants.js';

/** Official helplines and links, each with verification status and date. */
const resourceSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    title: { type: String, required: true, trim: true },
    titleHi: { type: String, trim: true },
    description: { type: String, trim: true, maxlength: 500 },
    category: { type: String, enum: RESOURCE_CATEGORIES, required: true },
    organization: { type: String, trim: true },
    url: {
      type: String,
      trim: true,
      validate: { validator: (v) => !v || /^https:\/\//i.test(v), message: 'URL must use https://' },
    },
    phone: { type: String, trim: true },
    scope: { type: String, enum: ['national', 'state', 'district'], default: 'national' },
    stateCode: { type: String, trim: true }, // for state/district scope
    hazards: { type: [{ type: String, enum: HAZARDS }], default: [] }, // empty = all hazards
    verified: { type: Boolean, default: false },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'pending' },
    lastVerifiedAt: Date,
    verifiedBy: { type: String, trim: true }, // user email or "seed"
    verificationNote: { type: String, trim: true },
    priority: { type: Number, default: 100 }, // lower shows first
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

resourceSchema.index({ category: 1, scope: 1, stateCode: 1 });
resourceSchema.index({ verified: 1, priority: 1 });
resourceSchema.index({ hazards: 1 });

export default mongoose.models.Resource || mongoose.model('Resource', resourceSchema);
