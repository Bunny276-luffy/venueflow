# VenueFlow — Stadium Crowd Safety & Operations Command Center

**VenueFlow** is a deterministic, physics-grounded stadium crowd safety and operations command center. It replaces guesswork and random mock metrics with mathematical crowd-flow modeling so venue operators can monitor matchday ingress, detect crush bottlenecks early, deploy turnstile/diversion mitigations, resolve triggered safety incidents with a persistent audit trail, and export verifiable matchday reports.

![VenueFlow Pre-Match Surge Command Center](docs/screenshots/01-pre-match-surge.png)

---

## Why VenueFlow Exists

Stadium gate bottlenecks, concourse crushes, halftime surges, and chaotic evacuations happen when operators lack real-time flow telemetry. VenueFlow models every turnstile queue, concourse corridor, and bowl tier using deterministic equations—**zero `Math.random()` noise anywhere in the codebase**.

### Governing Crowd-Physics Equations (`frontend/src/engine/simulation.js`)

- **Queue Flow Conservation**: `Q(t + 1) = max(0, Q(t) + ArrivalRate(t) - Throughput(t))` with atomic integer deltas so `sum(zone.pax) === totalAttendance` holds exactly across every tick and split.
- **Little's Law Wait Time**: `W = Q / Throughput` (minutes), where `Throughput = openLanes * 3 pax/min` (and `Infinity` / `BLOCKED` when a gate is closed with queued spectators).
- **Spatial Crowd Density**: `D = Pax / Area` (`pax/m²`), guarded against zero-area, zero-lane, and negative-value inputs.
- **Fruin / UK Green Guide Level-of-Service Thresholds**:
  | Band | Density (`pax/m²`) | LoS | Tactical Color | Operational Meaning |
  | --- | --- | --- | --- | --- |
  | **Safe Flow** | `< 2.0` | LoS A–C | `#16A34A` Green | Free movement, normal ingress |
  | **Elevated Load** | `2.0 – 3.0` | LoS D | `#D97706` Amber | Congestion forming, monitor closely |
  | **Surge Warning** | `3.0 – 3.5` | LoS E | `#EA580C` Orange | Restricted flow, trigger relief actions |
  | **Critical Crush** | `> 3.5` | LoS F | `#DC2626` Red | Immediate crush hazard / active alert |

---

## Command Center Walkthrough

| Pre-Match Gate Mitigation | Halftime Peak Concourse Surge |
| :---: | :---: |
| ![Gate A Relief Turnstiles & Incident Audit](docs/screenshots/02-gate-mitigation-resolved.png) | ![Halftime Peak](docs/screenshots/03-halftime-peak.png) |

| Emergency Evacuation (Inverted Flow) | Normal Ingress (Safe Flow) |
| :---: | :---: |
| ![Emergency Evacuation](docs/screenshots/04-emergency-evacuation.png) | ![Normal Ingress](docs/screenshots/05-normal-ingress.png) |

### Key Operational Capabilities
- **Top Scenario & Playback Command Bar**: Switch cleanly between `Normal Ingress`, `Pre-Match Surge`, `Halftime Peak`, and `Emergency Evacuation` (inverting flow outward on the live stadium crowd); control playback with `Play/Pause`, `1x`, `2x`, `5x`, and `Reset`.
- **Precision Interactive SVG Stadium Map**: Multi-tier architectural bowl (`North`, `South`, `East`, `West` concourses, `Upper Deck`, `Lower Bowl`, pitch, and perimeter `Gate A`–`Gate E` stations) with live density coloring, directional flow arrows (inverted outward in red during evacuation), queue/wait badges, and lane utilization bars.
- **Zone & Gate Drill-Down Inspector**: Click any sector or gate to inspect `pax/m²`, occupancy %, inflow/outflow `pax/min`, net flow, and Little's Law wait time. Deploy deterministic mitigations:
  - **Gates**: `Open Relief Turnstiles (+2 Lanes)`, `Open Auxiliary Lane`, `Close Turnstile Lane`, `Emergency Close / Reopen`.
  - **Zones**: `Redirect Flow (25%)` to any target zone, `Trigger Local Egress (50%)`.
- **Telemetry Trend & Sector Density Matrix**: Inline deterministic SVG trend line plotting the last 30 ticks of peak density against `2.0` elevated and `3.5` critical crush lines, paired with clickable sector density bars.
- **Incident Ledger & Persistent Audit Trail**: Automatic deduplicated alerting for elevated/surge/critical density and `> 15 min` (or blocked) gate waits. Supports `Acknowledge`, `Dispatch Steward`, and `Resolve Incident` with inline operator **resolution notes** persisted under versioned `localStorage` schema (`venueflow_alert_history_v3`, with automatic migration from `v2`).
- **Matchday Report Export**: Downloads timestamped **CSV** (RFC 4180 escaped with formula-injection protection, including `Resolved At` and `Resolution Note` columns) and structured **JSON** snapshots.

---

## Architecture & Cloud Topology

**VenueFlow runs 100% self-contained on Vercel** because the deterministic crowd simulation engine executes entirely client-side in React/Vite with zero required backend API calls.

An optional FastAPI service (`backend/main.py`) is included for server-hosted deployments or health-check linking (`GET /api/health`):
- **Frontend (`frontend/`)**: React 18, Vite 5, Lucide Icons, Vitest, custom tactical CSS (`src/index.css`). Configured with `frontend/vercel.json` SPA rewrites and security headers.
- **Optional Backend (`backend/`)**: FastAPI + Uvicorn (`GET /api/health`, SPA static fallback for `frontend/dist/`, HTTP `404` for unknown `/api/` routes). Supports env-driven `CORS_ORIGINS` / `ALLOWED_ORIGINS` / `FRONTEND_URL` and dynamic `PORT` in `backend/Dockerfile`.
- **Environment Variable Handling (`frontend/src/config/api.js`)**: Zero hardcoded `localhost` URLs. When `VITE_API_URL` is unset, VenueFlow runs cleanly in `Standalone Client Engine` mode with zero outbound requests.

---

## Local Development & Verification

### Frontend
```bash
cd frontend
npm install
npm run dev      # Dev server on http://localhost:3000
npm test         # Vitest suite (17 tests)
npm run build    # Production bundle in frontend/dist/
```

### Optional Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8080
python -m pytest -v   # API & CORS suite (3 tests)
```

### Verified Checks (Latest Run)
- **Randomness Audit**: `0` `Math.random()` occurrences in `frontend/src/` and `backend/`.
- **Frontend Tests**: `17 / 17` passed (`src/engine/simulation.test.js` + `src/App.test.jsx`).
- **Backend Tests**: `3 / 3` passed (`backend/tests/test_api.py`).
- **Production Build**: `vite build` succeeded (`dist/assets/index-CqVjJhIZ.js` — `62.24 kB` gzipped).
- **Live Browser Check (`1440×900` Headless Chrome)**: Zero horizontal overflow, zero console/page/local-request errors, verified Gate A relief-lane wait-time drop (`21 min -> 15 min`), alert resolution note persistence, and CSV/JSON downloads.

---

## Cloud Deployment (Vercel Standalone / Optional Render API)

### Option A — Recommended: Vercel Only (Self-Contained)
1. **Import repo** on Vercel (or redeploy existing project).
2. **Root Directory**: `frontend`
3. **Framework Preset**: `Vite`
4. **Build Command**: `npm run build`
5. **Output Directory**: `dist`
6. **Environment Variables**: Leave `VITE_API_URL` unset.

### Option B — Optional: Vercel (`frontend`) + Render (`backend`)
1. Deploy `backend/` as a Render Web Service (Root Directory: `backend`, Build: `pip install -r requirements.txt`, Start: `uvicorn main:app --host 0.0.0.0 --port $PORT`).
2. Set Render Environment Variable: `CORS_ORIGINS=https://<your-vercel-domain>.vercel.app`.
3. Set Vercel Environment Variable: `VITE_API_URL=https://<your-render-service>.onrender.com` and redeploy frontend.

---

**Operational Notice**: VenueFlow is engineered for crowd-safety simulation, training, and operational planning. Validate emergency procedures against local fire and stadium safety regulations.
