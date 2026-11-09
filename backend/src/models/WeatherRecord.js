import mongoose from 'mongoose';
import { WEATHER_SOURCES, pointSchema } from './constants.js';

/**
 * Daily (or hourly) weather observation / forecast for a location.
 * One document per (location, date, source, kind, resolution).
 */
const weatherRecordSchema = new mongoose.Schema(
  {
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    locationCode: { type: String, required: true },
    point: { type: pointSchema, required: true },
    date: { type: Date, required: true },
    resolution: { type: String, enum: ['hourly', 'daily'], default: 'daily' },
    kind: { type: String, enum: ['observed', 'forecast', 'reanalysis'], default: 'observed' },
    source: { type: String, enum: WEATHER_SOURCES, required: true },
    isSynthetic: { type: Boolean, default: false },
    metrics: {
      tempMaxC: Number,
      tempMinC: Number,
      tempMeanC: Number,
      apparentTempMaxC: Number,
      precipitationMm: Number,
      precipitationProbability: Number,
      humidityPct: Number,
      windSpeedKmh: Number,
      windGustKmh: Number,
      windDirectionDeg: Number,
      pressureHpa: Number,
      soilMoisture: Number,
      cloudCoverPct: Number,
      weatherCode: Number,
    },
    fetchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

weatherRecordSchema.index(
  { locationCode: 1, date: 1, source: 1, kind: 1, resolution: 1 },
  { unique: true, name: 'uniq_location_date_source' },
);
weatherRecordSchema.index({ point: '2dsphere' });
weatherRecordSchema.index({ date: -1 });

export default mongoose.models.WeatherRecord || mongoose.model('WeatherRecord', weatherRecordSchema);
