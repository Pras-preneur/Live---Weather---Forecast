import mongoose from 'mongoose';
import { HAZARDS, PHASES } from './constants.js';

const completedItemSchema = new mongoose.Schema(
  {
    itemKey: { type: String, required: true },
    completedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

/** A user's progress on one checklist (optionally scoped to a location). */
const userProgressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    checklist: { type: mongoose.Schema.Types.ObjectId, ref: 'Checklist', required: true },
    hazard: { type: String, enum: HAZARDS, required: true },
    phase: { type: String, enum: PHASES, required: true },
    checklistVersion: { type: Number, default: 1 },
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
    completedItems: { type: [completedItemSchema], default: [] },
    totalItems: { type: Number, default: 0 },
    percentComplete: { type: Number, min: 0, max: 100, default: 0 },
  },
  { timestamps: true },
);

userProgressSchema.index({ user: 1, checklist: 1 }, { unique: true });
userProgressSchema.index({ user: 1, updatedAt: -1 });

export default mongoose.models.UserProgress || mongoose.model('UserProgress', userProgressSchema);
