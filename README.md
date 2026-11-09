# Weather Impact Preparedness Checklist Portal

India-focused portal for location-specific weather risk, AI explanations, disaster checklists and verified emergency resources.

> **Advisory information only. Always follow official IMD / NDMA / local authority warnings.**

| Service | Stack | Port |
|---|---|---|
| `backend/` | Node 20+, Express, Mongoose | 5000 |
| `ai-service/` | Python 3.12, FastAPI (ML + Nemotron from Phase 5) | 8000 |
| `frontend/` | Vite, Three.js, Leaflet, Chart.js (Phase 3) | 5173 |

## Build status

- [x] **Phase 1**: scaffold, `.env` detection, MongoDB auto-connect, `/api/v1/health`, Docker, models, indexes, seed
- [x] **Phase 2**: auth (JWT + rotating refresh), RBAC, locations, checklists, progress, resources, admin, audit log, Swagger — see [docs/api.md](docs/api.md)
- [x] **Phase 3**: frontend shell, design system, 3D Earth + 2D fallback, search, auth pages, resources page — see [docs/frontend.md](docs/frontend.md)
- [x] **Phase 4**: Open-Meteo weather API (current, forecast, overview, cached with stale fallback) + weather map & forecast page
- [x] **Phase 5**: FastAPI ML service (features, rules baseline, per-hazard gradient-boosting models, explanations) + `POST /analyze` + risk panels in the UI. **Trained on simulated data**: see [docs/model-card.md](docs/model-card.md)
- [x] **Phase 6**: NVIDIA Nemotron plain-language explanations (`POST /analyze/explain`), grounded in our own analysis, number-checked, English/Hindi, with a template fallback when the key is missing or the model misbehaves
- [x] **Phase 7**: interactive checklists (tick items, saved progress, ordered by your risk, English/Hindi, exports), user dashboard (preparedness score, per-hazard progress, home and saved places, activity) and admin panel (checklist editing with versions, resource verification, users and roles, audit log)
- [x] **Phase 8**: security review ([docs/security.md](docs/security.md)), CSP, SMTP password-reset email, frontend Docker image (nginx), deployment guides for Docker / Render / Vercel / AWS ([docs/deployment.md](docs/deployment.md))

## Run the frontend

```bash
cd frontend && npm install && npm run dev   # http://localhost:5173 (needs the backend on :5000)
```

## Quick start

Your existing `.env` (project root, or `backend/.env`) must contain a MongoDB connection string. Any of `MONGODB_URI`, `MONGO_URI`, `MONGO_URL`, `DATABASE_URL`, `DB_URI`, or any variable whose value starts with `mongodb://` / `mongodb+srv://` is detected. Database name comes from `DB_NAME` / `MONGODB_DB`, else the URI path, else `weather_preparedness`.

```bash
cd backend
npm install
npm run env:ensure        # appends ONLY missing vars (JWT secrets generated); never edits existing lines
npm run test:unit         # 21 fast unit tests (no database)
npm run test:integration  # 24 API tests against an in-memory MongoDB (first run downloads a mongod binary)
npm run seed              # idempotent upsert: 36 states/UTs, 137 districts, 18 checklists, 17 resources
npm run verify            # prints masked cluster host, DB name, collections, doc counts, indexes
npm run dev               # starts API after DB connects
```

Then open http://localhost:5000/api/v1/health — `200` with `"database": { "state": "connected" }` means the API is up. It returns `503` if the DB is unreachable. API docs: http://localhost:5000/api/v1/docs.

Integration tests never touch your real database: they override `MONGODB_URI`/`DB_NAME` with a throwaway one. Set `MONGODB_TEST_URI` to use a local mongod instead of the in-memory download.

Optional: set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (10+ chars) in `.env` before `npm run seed` to create the first admin.

### With Docker

```bash
docker compose up --build              # site :8080, backend :5000, ai-service :8000, using your .env at runtime
docker compose --profile cache up      # also start Redis
```

`.env` is excluded from images via `.dockerignore`; containers read it through `env_file`.

## Connection troubleshooting

The API logs only `MongoDB connected: cluster0.*****.mongodb.net / <db>` — never the URI, user or password. On failure it retries with backoff (1s, 2s, 4s, 8s) and then exits with a specific hint:

| Message | Fix |
|---|---|
| Could not reach any cluster node in time | Add your current IP in Atlas → Network Access |
| Authentication failed | Check DB user/password; URL-encode `@ : / ? #` in the password |
| DNS/SRV lookup failed | Check the host; some networks block SRV — try a hotspot or the non-SRV `mongodb://` string |
| No MongoDB connection string found | Add `MONGODB_URI=...` to your `.env` |

## Project layout

```
backend/     src/{config,routes,controllers,services,models,middleware,utils,seeds}, scripts/, tests/
ai-service/  app/ (FastAPI, features, rules, synthetic data, modeling, service), tests/ (pytest), models/ (generated)
frontend/    Vite app: src/{pages,components,services,three,map,styles}, tests/, Dockerfile + nginx.conf
docs/        architecture.md, api.md, frontend.md, model-card.md, security.md, deployment.md
```
