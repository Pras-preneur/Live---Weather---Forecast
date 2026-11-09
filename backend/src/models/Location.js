import mongoose from 'mongoose';
import { HAZARDS, LOCATION_TYPES, pointSchema } from './constants.js';

/**
 * Country / state / UT / district in one collection, linked by parentCode.
 * `code` is unique per location: ISO 3166-2 for states (IN-KA), and
 * <stateCode>-<slug> for districts (IN-KA-bengaluru-urban).
 * `countryCode` keeps the schema ready for global expansion.
 */
const locationSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    nameHi: { type: String, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    type: { type: String, enum: LOCATION_TYPES, required: true },
    countryCode: { type: String, default: 'IN', uppercase: true },
    stateCode: { type: String, trim: true }, // for districts: parent state code; for states: own code
    parentCode: { type: String, trim: true },
    point: { type: pointSchema, required: true }, // representative point (capital or HQ)
    pointKind: { type: String, enum: ['capital', 'headquarters', 'centroid'], default: 'headquarters' },
    bbox: { type: [Number], default: undefined }, // [minLon, minLat, maxLon, maxLat] when known
    // Indicative hazard exposure from public hazard atlases; refined by ML features later.
    hazardTags: { type: [{ type: String, enum: HAZARDS }], default: [] },
    isCoastal: { type: Boolean, default: false },
    isHilly: { type: Boolean, default: false },
    population: Number,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

locationSchema.index({ point: '2dsphere' });
locationSchema.index({ type: 1, stateCode: 1, name: 1 });
locationSchema.index({ countryCode: 1, type: 1 });
locationSchema.index({ name: 'text', nameHi: 'text' }, { weights: { name: 5, nameHi: 3 }, name: 'location_text' });

export default mongoose.models.Location || mongoose.model('Location', locationSchema);
