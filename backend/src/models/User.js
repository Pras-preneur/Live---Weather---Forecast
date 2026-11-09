import mongoose from 'mongoose';
import { ROLES } from './constants.js';

const savedLocationSchema = new mongoose.Schema(
  {
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    label: { type: String, trim: true, maxlength: 60 },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'user', index: true },
    isActive: { type: Boolean, default: true },

    profile: {
      phone: { type: String, trim: true, maxlength: 20 },
      preferredLanguage: { type: String, enum: ['en', 'hi'], default: 'en' },
      homeLocation: { type: mongoose.Schema.Types.ObjectId, ref: 'Location' },
      savedLocations: { type: [savedLocationSchema], default: [] },
      avatarUrl: { type: String, trim: true },
    },

    // Incremented to invalidate all access + refresh tokens (logout-everywhere, password/role change).
    tokenVersion: { type: Number, default: 0, select: false },
    // Active refresh-token sessions (rotation + reuse detection). Only hashes of jti are stored.
    sessions: {
      type: [
        new mongoose.Schema(
          {
            jtiHash: { type: String, required: true },
            expiresAt: { type: Date, required: true },
            createdAt: { type: Date, default: Date.now },
            userAgent: { type: String, maxlength: 300 },
            ip: { type: String, maxlength: 64 },
          },
          { _id: false },
        ),
      ],
      default: [],
      select: false,
    },
    passwordReset: {
      tokenHash: { type: String, select: false },
      expiresAt: { type: Date, select: false },
    },
    lastLoginAt: Date,
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.passwordReset;
        delete ret.sessions;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.index({ createdAt: -1 });

export default mongoose.models.User || mongoose.model('User', userSchema);
