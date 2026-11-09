import mongoose from 'mongoose';
/** Shared enums so models, validators and seeds never drift apart. */
export const ROLES = ['user', 'admin'];
export const HAZARDS = ['flood', 'heavy_rainfall', 'cyclone', 'heatwave', 'drought', 'landslide'];
export const PHASES = ['before', 'during', 'after'];
export const PRIORITIES = ['critical', 'high', 'medium', 'low'];
export const RISK_LEVELS = ['Low', 'Moderate', 'High', 'Severe'];
export const LOCATION_TYPES = ['country', 'state', 'union_territory', 'district'];
export const RESOURCE_CATEGORIES = [
  'emergency_helpline',
  'national_agency',
  'state_sdma',
  'forecast_warning',
  'rescue_response',
  'health',
];
export const VERIFICATION_STATUSES = ['verified', 'pending', 'unverified', 'broken'];
export const WEATHER_SOURCES = ['open-meteo', 'nasa-power', 'gpm-imerg', 'merra-2', 'imd', 'mosdac', 'synthetic'];

/** Reusable GeoJSON Point sub-schema definition ([lon, lat] order). */
export const pointDef = {
  type: { type: String, enum: ['Point'], default: 'Point', required: true },
  coordinates: {
    type: [Number],
    required: true,
    validate: {
      validator: (c) => c.length === 2 && c[0] >= -180 && c[0] <= 180 && c[1] >= -90 && c[1] <= 90,
      message: 'coordinates must be [longitude, latitude]',
    },
  },
};

/**
 * Sub-schema for GeoJSON points. Use `{ type: pointSchema, required: true }`: passing the plain
 * pointDef object as `type` makes Mongoose read its inner `type`/`required` keys as options.
 */
export const pointSchema = new mongoose.Schema(pointDef, { _id: false });
