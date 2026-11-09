# Frontend (Phase 3)

Vite + vanilla JS (ES modules), Three.js for the globe. No framework; DOM is built with `h()` (`src/utils/dom.js`), which only uses `textContent`, so API data can't inject HTML.

## Run
```bash
cd frontend
npm install
cp .env.example .env     # optional; defaults work in dev
npm run dev              # http://localhost:5173  (proxies /api -> http://localhost:5000)
npm test                 # unit + contrast tests (node:test, no browser needed)
npm run build && npm run preview
```
Start the backend first (`cd backend && npm run dev`) so search, locations and resources load.

## Structure
| Path | Purpose |
|---|---|
| `src/main.js` | boot: shell, session restore, router |
| `src/router.js` | hash router, lazy pages, auth/admin/guest guards |
| `src/services/` | `api.js` (envelope unwrap, timeout, single-flight 401 refresh), auth, locations, resources, weather (Phase 4) |
| `src/state/store.js` | tiny pub/sub store: user, theme, sidebar, 2D/3D mode, picked place |
| `src/components/` | shell (sidebar, top bar, search combobox, avatar menu), toast, skeleton, ring, sparkline |
| `src/pages/` | home (globe + cards), resources, auth, placeholders for Phases 4/7 |
| `src/three/` | `globe.js` (WebGL globe), `earthTexture.js` (procedural textures) |
| `src/map/flatmap.js` | canvas 2D map: the 2D toggle and the no-WebGL fallback |
| `src/data/landData.js` | hand-authored coarse outlines (illustrative, **not** an official map) |
| `src/styles/` | tokens (dark/light), layout, components, home, pages |

## Behaviour
- **Auth**: access token is kept in memory only; the refresh token is the httpOnly cookie. On load the app calls `/auth/refresh` to restore the session. A 401 triggers one shared refresh and a retry; if that fails the user is sent to sign in.
- **Globe**: drag to rotate, wheel/pinch to zoom, click to select; arrow keys and +/- work when the canvas is focused. Auto-rotates only when idle and never with `prefers-reduced-motion`. Pauses when off-screen or the tab is hidden. If WebGL or three fails to load, or the context is lost, the 2D map is used.
- **Keyboard / screen readers**: the search box and the "Jump to state" menu are the accessible ways to pick a place. Risk is shown with text and an icon as well as colour. A skip link and a polite live region announce page changes.
- **Real textures**: drop `earth-day.jpg` / `earth-night.jpg` into `public/textures/` and the globe uses them instead of the procedural ones. Real state boundaries (GeoJSON) can replace the marker approach later.
- **Theme**: dark by default; the choice is saved. The globe stage is always dark.

## Weather map (Phase 4)
`#/map`: per-state current weather on the 2D map (Temperature / Rain / Wind layers, values printed on every marker), place details with 7-day and 48 h charts (hand-drawn SVG, with a data table for screen readers), indicative heads-up list, "Use my location", retry and stale-data notices. The home weather card uses the same API. No tile map library is used: the map is the in-house canvas map, so there are no tile-server keys or licences to manage. Leaflet/MapLibre can be added later if street-level maps are wanted.

## Risk panels (Phase 5)
The map page shows full per-hazard risk (level text + symbol, score bar, confidence, top factors) and the home card shows the top three. Both state that the estimate comes from a model trained on simulated data. The map page also has an on-demand **Explain in plain language** panel (English / हिन्दी) showing the summary, what it means and what to do, a badge saying whether Nemotron or the standard template wrote it, and the official-warnings disclaimer. If the AI service is down, the cards say so and the rest of the page keeps working.

## Not yet built
AI explanation (6), interactive checklists, dashboard and admin UI (7). Their routes show a placeholder; the checklist placeholder links to the API's export endpoint.

## Deploy
Static build in `dist/`. On Vercel, edit `vercel.json` and replace `YOUR-BACKEND-HOST`. If the API is on another origin, set `VITE_API_BASE_URL` at build time and add the frontend origin to the backend's CORS allowlist (the refresh cookie needs `SameSite=None; Secure` cross-site).

## Checklists, dashboard and admin (Phase 7)

- **/checklists**: one card per hazard, ordered by the latest risk estimate (from the home or map page; alphabetical until a place is picked). High/Severe hazards show an "Act now" line and mark critical/high items "Do first". Before / During / After sections, per-item checkboxes saved immediately with `PUT /progress/:checklistId/items/:key` (optimistic; the tick is reverted and a message shown if the save fails). Signed-out visitors can tick items for this visit only and are told so. English/हिन्दी switch (items without a Hindi text fall back to English) and `.md/.txt/.csv/.json` export links.
- **/dashboard** (signed in): preparedness score ring and band (critical items weigh more), progress per hazard, suggested next steps, home location, saved places, recent activity.
- **/admin** (admin only; the API enforces it too): tabs for Overview, Checklists (edit/add/remove items, hide/publish; every save bumps the version and is audited, item keys never change so user progress survives), Resources (set verification status and note), Users (role, activate/deactivate; own row locked) and Audit log (filter by type and action). Tabs support arrow keys.

## Performance

- Every page is a lazy chunk; the app shell loads first. In an esbuild bundle of the app code (measured in the build sandbox, not `vite build`), the main script is about 3 kB gzipped, the largest page chunk (map) about 6 kB, and all CSS about 6 kB gzipped. Three.js is **not** included in those figures: it is split into its own chunk (`manualChunks`) and only loaded when the 3D globe is shown, so the 2D map and every other page do not pay for it.
- The 2D map is a single canvas; charts are small SVG; nothing blocks on web fonts (`display=swap`).
- API reads are cached on the server (weather 10 min, analysis 10 min, explanations 15 min) and in-flight requests are cancelled when you pick another place.
- nginx and `vercel.json` serve `/assets/*` with a one-year immutable cache (file names are content-hashed) and `index.html` with `no-cache`, plus gzip.
- Please run Lighthouse on your own deployment: it was not run here.
