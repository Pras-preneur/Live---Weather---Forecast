import mongoose from 'mongoose';
import { HAZARDS } from './constants.js';

/** Versioned record of every trained ML model (written by the AI service pipeline). */
const modelMetadataSchema = new mongoose.Schema(
  {
    modelName: { type: String, required: true, trim: true }, // e.g. "flood_risk"
    hazard: { type: String, enum: HAZARDS, required: true },
    version: { type: String, required: true, trim: true }, // e.g. "2026.11.09-1"
    algorithm: { type: String, trim: true }, // xgboost / lightgbm / random_forest / logistic
    task: { type: String, enum: ['classification', 'regression'], default: 'classification' },
    dataMode: { type: String, enum: ['real', 'synthetic', 'mixed'], required: true },
    dataSources: { type: [String], default: [] },
    trainingWindow: { start: Date, end: Date },
    features: { type: [String], default: [] },
    metrics: { type: mongoose.Schema.Types.Mixed, default: {} }, // precision/recall/f1/roc_auc/rmse...
    hyperparameters: { type: mongoose.Schema.Types.Mixed, default: {} },
    artifactPath: { type: String, trim: true },
    isActive: { type: Boolean, default: false },
    trainedAt: { type: Date, default: Date.now },
    notes: String,
  },
  { timestamps: true },
);

modelMetadataSchema.index({ modelName: 1, version: 1 }, { unique: true });
modelMetadataSchema.index({ hazard: 1, isActive: 1 });

export default mongoose.models.ModelMetadata || mongoose.model('ModelMetadata', modelMetadataSchema);
