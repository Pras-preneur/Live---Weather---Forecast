# Deployment guide

Three services: **frontend** (static site), **backend** (Node API) and **ai-service** (Python). MongoDB is your existing Atlas cluster. Nothing here creates a database.

Secrets live only in environment variables (or your host's secret store). Never put them in the repo or in `.env.example`.

## Environment variables you must set in production

| Variable | Service | Notes |
|---|---|---|
| `MONGODB_URI` (and `DB_NAME`) | backend | Your Atlas connection string. Allow the host's outbound IPs in Atlas Network Access. |
| `NODE_ENV=production` | backend | Secure cookies, JSON logs, no dev reset links. |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | backend | Long random values, different from each other. `npm run env:ensure` generates them locally. |
| `CORS_ORIGIN` | backend | Comma-separated list of the exact site origins, e.g. `https://portal.example.com`. |
| `AI_SERVICE_URL`, `AI_SERVICE_TOKEN` | backend + ai-service | Same token on both sides; required in production: without it the AI service refuses requests. |
| `NVIDIA_API_KEY` (optional) | ai-service | Without it, explanations use the built-in template and say so. |
| `PASSWORD_RESET_URL` | backend | `https://<site>/#/reset` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | backend | Optional. Without `SMTP_HOST` no reset email is sent in production. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | backend | Used by `npm run seed` to create the first admin. Remove the password from the environment afterwards. |

**Cookies.** If the site and API share an origin (nginx or the Vercel rewrite below) the defaults work. If they are on different sites, set `COOKIE_SAMESITE=none` (needs HTTPS) and list the site in `CORS_ORIGIN`.

**First deploy:** run the seed once against your cluster: `cd backend && npm run seed` (idempotent). Then `npm run verify`.

## Docker (any VM or your laptop)

```bash
docker compose up --build
```

- Site: http://localhost:8080 (nginx serves the build and proxies `/api` to the backend).
- API: http://localhost:5000/api/v1/health, docs at `/api/v1/docs`.
- AI service: internal only (not published to the host). The model is trained when the image is built.

Compose reads your `.env` through `env_file`; the file is never copied into an image.

## Render

1. **ai-service**: New → Web Service → Docker, root directory `ai-service`. Add `AI_SERVICE_TOKEN` and optionally `NVIDIA_API_KEY`. Health check path `/health`.
2. **backend**: Web Service → Docker, root directory `backend`. Set the variables above; `AI_SERVICE_URL` is the ai-service's URL. Health check path `/api/v1/health`.
3. **frontend**: Static Site, root `frontend`, build `npm install && npm run build`, publish `dist`. Add a rewrite rule `/api/*` → `https://<backend>.onrender.com/api/*` (type: Rewrite) and a catch-all `/*` → `/index.html`.
4. Free instances sleep when idle, so the first request can take about a minute.

## Vercel (frontend) + any host for the API

1. Import the repo, root directory `frontend`. Framework preset: Vite.
2. Edit `frontend/vercel.json`: replace `YOUR-BACKEND-HOST` with your backend's host. Security headers and caching are already in that file.
3. Deploy the backend and AI service with Render, AWS or Docker as described here.
4. Put the Vercel URL in the backend's `CORS_ORIGIN` and `PASSWORD_RESET_URL`.

## AWS

A simple, inexpensive layout:

- **ECR + ECS Fargate** (or App Runner) for `backend` and `ai-service` (build the two Dockerfiles). Put the secrets in **Secrets Manager** and inject them as container environment variables. Keep `ai-service` on a private subnet; only the backend needs to reach it.
- **Application Load Balancer** in front of the backend (HTTPS via ACM). The app already trusts one proxy hop.
- **Frontend**: build with `npm run build` and upload `dist/` to **S3 + CloudFront** (create a behaviour that forwards `/api/*` to the ALB and a custom error response 403/404 → `/index.html`), or run the `frontend` Docker image on ECS.
- **Atlas**: allow the NAT gateway's elastic IP in Network Access, or use PrivateLink.
- **Logs**: the backend writes one JSON line per event to stdout, which CloudWatch collects.

## After deploying: smoke test

1. `/api/v1/health` returns 200 with the database `connected`.
2. Open the site, pick a state, see weather and risk.
3. "Explain in plain language" shows a badge: "Written by NVIDIA Nemotron" (key set) or "Standard explanation" (no key).
4. Register, tick a checklist item, reload: the tick is still there.
5. Sign in as the admin and open `/admin`.

## Scaling notes

The weather, analysis and explanation caches and the rate limiters are in memory per backend instance. That is fine for one or a few instances; for many, put sticky sessions in front or add a shared store (`REDIS_URL` is reserved for this and is **not wired up yet**).
