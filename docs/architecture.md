# Architecture

```
Browser: Vite + vanilla JS, Three.js globe (lazy), canvas 2D map, SVG charts
   │  HTTPS  /api/v1/*   (same origin via nginx / Vercel rewrite)
   ▼
Express backend ── POST /analyze ───────▶ FastAPI AI service (gradient-boosting models + rules)
   │   auth/RBAC, locations, weather,  └─ POST /analyze/explain ─▶ NVIDIA Nemotron (checked, template fallback)
   │   checklists, progress, resources,
   │   admin, cache, rate limits, SMTP
   ├──▶ Open-Meteo (forecast, past rain; free, no key)
   ▼
MongoDB (your Atlas cluster)
```

## Startup sequence (backend)

1. `config/env.js` loads `<root>/.env` then `backend/.env` (never overrides values already injected by Docker) and detects the Mongo URI variable and DB name.
2. `config/db.js` connects with `serverSelectionTimeoutMS` and exponential backoff; logs a masked host only.
3. All models register, then `ensureIndexes()` runs `createIndexes()` per model (adds missing indexes, never drops).
4. Only then does Express start listening. SIGINT/SIGTERM close HTTP, then Mongo.

## Collections

| Collection | Purpose | Key indexes |
|---|---|---|
| users | accounts, roles, profile, saved locations | email (unique), role |
| locations | country / states / UTs / districts | code (unique), point **2dsphere**, text(name, nameHi) |
| weatherrecords | observed / forecast / reanalysis per location-day | (locationCode, date, source, kind, resolution) unique, point **2dsphere** |
| checklists | one per hazard × phase, versioned | (hazard, phase) unique |
| userprogresses | per-user completion per checklist | (user, checklist) unique |
| resources | helplines and official links with verification | slug (unique), category/scope/state |
| modelmetadatas | trained model versions + metrics | (modelName, version) unique |
| auditlogs | admin update history with before/after | createdAt, (entityType, entityId) |
| activitylogs | user activity feed | (user, createdAt), TTL 180 days |

## Hazards

`flood`, `heavy_rainfall`, `cyclone`, `heatwave`, `drought`, `landslide` (defined once in `backend/src/models/constants.js`).

## Global expansion

Locations carry `countryCode` and ISO 3166-2 codes; adding another country means seeding its subdivisions with the same shape.
