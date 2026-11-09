import mongoose from 'mongoose';
import { HAZARDS, PHASES, PRIORITIES } from './constants.js';

const itemSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true }, // stable id used by UserProgress
    text: { type: String, required: true, trim: true, maxlength: 400 },
    textHi: { type: String, trim: true, maxlength: 400 },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { _id: false },
);

/**
 * One checklist per (hazard, phase). `version` increments on every admin
 * edit; the audit log keeps the before/after snapshots.
 */
const checklistSchema = new mongoose.Schema(
  {
    hazard: { type: String, enum: HAZARDS, required: true },
    phase: { type: String, enum: PHASES, required: true },
    title: { type: String, required: true, trim: true },
    titleHi: { type: String, trim: true },
    description: { type: String, trim: true },
    items: {
      type: [itemSchema],
      validate: {
        validator: (items) => new Set(items.map((i) => i.key)).size === items.length,
        message: 'Checklist item keys must be unique',
      },
    },
    version: { type: Number, default: 1 },
    source: { type: String, trim: true }, // e.g. "Adapted from NDMA guidelines"
    isActive: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

checklistSchema.index({ hazard: 1, phase: 1 }, { unique: true });
checklistSchema.index({ isActive: 1, hazard: 1 });

export default mongoose.models.Checklist || mongoose.model('Checklist', checklistSchema);
