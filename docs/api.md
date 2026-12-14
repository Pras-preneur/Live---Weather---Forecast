# API reference (v1)

Interactive docs: **http://localhost:5000/api/v1/docs** (Swagger UI) · raw spec: `/api/v1/openapi.json`.

## Conventions

- Base path `/api/v1`. JSON in, JSON out.
- Success: `{ "success": true, "data": ..., "meta": { page, limit, total, totalPages, hasNext, hasPrev } }`
- Error: `{ "success": false, "error": { "code": "BAD_REQUEST", "message": "...", "details": [{ location, path, message }] } }`
- Pagination: `?page=1&limit=20` (max 100). Unknown body fields are rejected (400).
- Auth: `Authorization: Bearer <accessToken>` (15 min). Refresh with `POST /auth/refresh`, which reads the httpOnly `wip_rt` cookie (send `credentials: 'include'` from the browser) and rotates it. Reusing an old refresh token signs the user out everywhere.
- Rate limits: 300 req / 15 min per IP overall; 20 failed attempts / 15 min on login, register and password endpoints. Responses carry `RateLimit` headers; 429 when exceeded.

## Endpoints

| Area | Method & path | Auth |
|---|---|---|
| Health | `GET /health` | – |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | – |
| | `POST /auth/forgot-password`, `/auth/reset-password` | – |
| | `POST /auth/logout-all` · `GET/PATCH /auth/me` · `POST /auth/me/password` | user |
| | `POST /auth/me/saved-locations` · `DELETE /auth/me/saved-locations/:locationId` | user |
| Locations | `GET /locations?type&state&hazard&q&sort&page&limit` | – |
| | `GET /locations/search?q=beng` · `GET /locations/nearest?lat&lon&type&maxKm` | – |
| | `GET /locations/states` · `GET /locations/states/:code/districts` · `GET /locations/:code` | – |
| Checklists | `GET /checklists?hazard&phase&risk=flood:High,heatwave:Moderate` | – |
| | `GET /checklists/:hazard` · `GET /checklists/:hazard/:phase` | – |
| | `GET /checklists/:hazard/export?format=md\|txt\|csv\|json&lang=en\|hi` | – |
| Progress | `GET /progress` · `GET /progress/summary?hazards=` · `GET /progress/activity` | user |
| | `PUT /progress/:checklistId/items/:itemKey {completed}` · `PUT /progress/:checklistId {completedItemKeys}` · `DELETE /progress/:checklistId` | user |
| Resources | `GET /resources?category&state&hazard&verified&includeUnverified&q` · `GET /resources/categories` · `GET /resources/:slug` | – |
| Weather | `GET /weather/current?lat&lon` · `GET /weather/forecast?lat&lon&days=1..16` | – |
| | `GET /weather/location/:code?days=` (stores daily forecast records) · `GET /weather/overview` (all states/UTs, one provider call) | – |
| Analysis | `POST /analyze {locationCode}` or `{lat, lon}` · `POST /analyze/explain {locationCode \| lat+lon, language: en\|hi}` · `GET /analyze/model-info` | – |
| Admin | `GET /admin/stats` | admin |
| | `GET/POST /admin/checklists` · `GET/PATCH/DELETE /admin/checklists/:id` | admin |
| | `POST /admin/checklists/:id/items` · `PATCH/DELETE /admin/checklists/:id/items/:key` | admin |
| | `GET/POST /admin/resources` · `PATCH/DELETE /admin/resources/:id` · `POST /admin/resources/:id/verify` | admin |
| | `GET /admin/audit-logs?entityType&entityId&action&actor&from&to` | admin |
| | `GET /admin/users?q&role&isActive` · `PATCH /admin/users/:id/role` · `PATCH /admin/users/:id/status` | admin |

## Behaviour worth knowing

- **Risk prioritization**: `/checklists?risk=…` orders hazards by level (Severe > High > Moderate > Low > unknown). For High/Severe hazards, the response marks critical and high items as `recommended: true` and sets `urgency: "act_now"`. Phase 5's `/analyze` output feeds this parameter directly.
- **Preparedness score**: completion weighted by priority (critical 3, high 2, medium/low 1) across the hazards relevant to the user. Hazards come from `?hazards=`, else the user's home-location hazard tags, else all six. Bands: < 40 "Needs attention", < 75 "Getting there", otherwise "Well prepared".
- **Versioning & audit**: every admin checklist edit bumps `version` and writes before/after snapshots to the audit log. A progress record whose `checklistVersion` lags shows `outdated: true`. Item keys are stable, so progress survives edits; keys of removed items are dropped.
- **Resource verification**: new resources start `pending`. Changing a URL or phone resets a resource to `pending`. The public list shows verified resources only, unless `includeUnverified=true`.
- **Deletes are soft by default** (`isActive=false`); `?hard=true` removes permanently, and for checklists also removes related user progress.
- **Safety rails**: admins can't change their own role or deactivate themselves, and the last active admin can't be demoted. Role changes and deactivation revoke the user's tokens immediately.
- **Password reset**: emailed when `SMTP_HOST` is set. For local testing without email, set `DEV_RESET_LINK=true` (ignored in production) to get `devResetUrl` / `devResetToken` in the response.
- **Refresh token**: browsers receive it only as an httpOnly cookie. Non-browser clients send `X-Token-Delivery: body` on register / login / password change to get it in the JSON.

## Weather (Phase 4)

- **Provider**: Open-Meteo (free, no key). Base URL and cache TTLs are env-configurable (`OPEN_METEO_BASE_URL`, `WEATHER_CACHE_TTL_SECONDS`, `WEATHER_STALE_TTL_SECONDS`, `WEATHER_TIMEOUT_MS`, `WEATHER_RATE_LIMIT_PER_MIN`). Responses are normalised (`temperatureC`, `precipitationMm`, `windSpeedKmh` …) so the provider can be swapped.
- **Caching**: per ~1 km cell, 10 min by default. If the provider fails, the last good copy (up to 6 h) is returned with `stale: true`; with nothing cached the API answers `502 WEATHER_UPSTREAM_ERROR`.
- **Alerts** in `/forecast` are indicative thresholds (heat ≥ 40 / 45 °C, rain bands from IMD's 24 h categories 64.5 / 115.6 / 204.5 mm, gusts ≥ 60 / 90 km/h). They are **not** IMD warnings and the UI says so.
- **Stored data**: `/weather/location/:code` upserts daily forecasts into `weatherrecords` (best-effort, never blocks the response) as training/history input for Phase 5.
- Limits: 60 weather requests/min per IP on top of the global limiter.

## Analysis (Phase 5)

`POST /analyze` fetches the forecast and the last 30 days of rain, sends them with the place's traits to the Python AI service, and returns:

```json
{ "location": {...}, "weather": { "current": {...}, "alerts": [...] },
  "analysis": { "overall": { "level": "High", "hazard": "flood", "score": 0.62 },
                "hazards": [ { "hazard": "flood", "level": "High", "score": 0.62, "mlScore": 0.6, "ruleScore": 0.65,
                               "confidence": "High", "factors": [ { "label": "Forecast rain over 3 days", "value": 182.4, "unit": "mm" } ], "notes": [] } ],
                "riskParam": "flood:High,heavy_rainfall:Moderate,...", "model": { "trainedOn": "synthetic" }, "disclaimer": "..." },
  "checklistsPath": "/api/v1/checklists?risk=flood%3AHigh%2C...", "cached": false }
```
- A raw `lat/lon` borrows coastal/hilly/hazard-tag traits from the nearest district within 150 km.
- Results are cached 10 min per place. If the AI service is down you get `503 AI_SERVICE_UNAVAILABLE`; weather and checklists keep working.
- The Node API sends `X-Service-Token` when `AI_SERVICE_TOKEN` is set; set the same value on the AI service (it then rejects callers without it). `/health` stays open.
- Models are **trained on simulated data**: see [model-card.md](model-card.md).
- `POST /analyze/explain` asks the AI service to write a plain-language explanation. The server builds the facts from its own cached analysis, never from client text. The reply has `summary`, `whatThisMeans[]`, `whatToDo[]`, `source` (`nemotron` or `template`), `fallbackReason`, `disclaimer` and `cached`. Nemotron output is validated: JSON shape, lengths, every number must come from the facts, no links, no overconfident wording. Any failure, or a missing `NVIDIA_API_KEY`, returns the deterministic template instead. Limited to 10 requests/min/IP (`EXPLAIN_RATE_LIMIT_PER_MIN`). The key never leaves the server and is never logged.
- `GET /analyze/model-info` returns the model card summary and records it in `modelmetadatas`.
