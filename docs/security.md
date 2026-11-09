# Security notes

What is in place, and what has and has not been verified.

## In place

| Area | Control |
|---|---|
| Secrets | `.env` / `*.env` ignored by git and Docker; `.env.example` has placeholders only; Mongo URI, username and password are never logged (masked host only; log lines also pass through a scrubber). NVIDIA key is read only by the AI service and never returned. |
| Auth | bcrypt hashes; 15-minute access JWT kept in memory by the frontend; 7-day refresh token in an httpOnly cookie, rotated on use with reuse detection; password change/reset and role change revoke every session. Reset links are single-use, hashed at rest, expire after 30 minutes, and the "forgot password" answer is identical for unknown emails. |
| Authorisation | Role checks on every `/admin` route in the API (the UI only hides links). Admins cannot demote or deactivate themselves; the last admin cannot be demoted. |
| Input | Zod validation on every body, query and param; unknown keys rejected on write endpoints; 100 kB body limit; NoSQL-operator and `__proto__` stripping middleware; simple query parser (no nested objects). |
| Output | The frontend builds the DOM with `textContent` only (no `innerHTML` anywhere in `frontend/src`), so API or LLM text cannot inject markup. External links are `https:` only with `rel="noopener noreferrer"`. |
| Browser | CSP `default-src 'self'` with script-src `'self'` (no inline scripts), frame-ancestors none, nosniff, referrer policy, permissions policy (nginx and `vercel.json`). The whole UI passes the browser tests with this CSP enforced. |
| Transport | helmet on the API, CORS allow-list with credentials, secure + SameSite cookies in production. |
| Abuse | Rate limits: general, strict for sign-in/reset, per-route for weather and analysis, tighter for the LLM explanation (10/min by default). Upstream calls have timeouts and caches. |
| LLM | Prompt contains only facts computed by our own models; the client cannot supply them. Output is parsed as JSON, length-limited, checked so every number comes from the facts (or is an allow-listed helpline), stripped of links, and rejected if it sounds overconfident. Any failure returns a template explanation. |
| Containers | Backend runs as `node`, AI service as `appuser`, nginx as the unprivileged image. No secrets in images. |
| Audit | Every admin change (checklists, resources, roles, status) is written to an audit log with before/after snapshots. |

## Known limits (be aware)

- **Not verified here:** live MongoDB integration tests, live Open-Meteo and NVIDIA calls, the real 3D globe and `vite build`, Docker builds, and real SMTP delivery were not run in the build sandbox. Run the commands in the README on your machine.
- **ML models are trained on simulated data** and are not validated against real disasters. The UI and API say so. Treat risk levels as advisory.
- **Alerts on the map are indicative, not IMD warnings.** Always follow official IMD / NDMA / local authority warnings.
- Resources are marked Verified only when an admin has checked them. The first seeded batch is mostly unverified.
- Rate limits and caches are per instance (see the deployment guide).
- Access tokens cannot be revoked before they expire (15 minutes) except through the token version check on refresh; keep the TTL short.
- Run `npm audit` and `pip-audit` before each release; dependencies were not scanned here.

## Reporting a problem

Open a private issue with the maintainers; do not post secrets or exploit details publicly.
