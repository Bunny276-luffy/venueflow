# VenueFlow: Stadium Crowd Safety & Operations Command Center

**VenueFlow** is a deterministic stadium operations simulator designed for safety officers and crowd managers. It replaces random metric generators with a mathematical crowd-flow model to simulate matchday scenarios and test tactical interventions.

## Core Features

### 1. Deterministic Crowd-Flow Engine (`frontend/src/engine/simulation.js`)
The simulation is powered by a deterministic state machine based on **Little's Law** and exact integer flow conservation principles:
- **Flow Conservation**: `Q(t+1) = max(0, Q(t) + ArrivalRate(t) - Throughput(t))` with atomic zone delta updates and remainder-preserving splits.
- **Density Monitoring**: Real-time `pax/m²` calculation across all 6 stadium zones with zero-area guards.
- **Queue Theory**: Gate wait times derived directly from live queue length and effective lane throughput (`3 pax/min` per open lane).

### 2. Interactive SVG Command UI
A dark-slate command center built with React 18 and custom utility CSS (`frontend/src/index.css`):
- **Interactive Stadium Bowl & Gates**: Click or keyboard-activate any zone (North/South/East/West Concourse, Upper Deck, Lower Bowl) or Gate A–E marker to inspect live metrics.
- **Tactical Operator Drawer (`OperatorDrawer.jsx`)**: Open/close individual turnstile lanes, emergency-close or reopen gates, divert 25% of zone occupancy to another zone, or trigger 50% local emergency egress.

### 3. Operational Scenarios
- **Normal Ingress**: Steady spectator flow entering Gates A–E into concourses and seating tiers.
- **Pre-Match Surge**: High-volume arrival testing gate throughput limits and wait-time thresholds.
- **Halftime Rush**: Bidirectional flow from seating tiers back into concourses.
- **Emergency Evacuation**: Stops inbound gate admission and evacuates seating tiers and concourses to zero occupancy.

### 4. Safety Alerts, Persistence & Incident Reporting
- **Automated Thresholds**: Alerts trigger when zone density exceeds `2.5 pax/m²` (warning) / `3.5 pax/m²` (critical), or gate wait time exceeds `15 min` (including blocked/closed gates with queued spectators).
- **Alert Deduplication & Persistence**: Active alerts deduplicate by source key instead of spamming every tick, and alert history persists in `localStorage` (`venueflow_alert_history_v2`).
- **Operator Workflow**: Acknowledge, Dispatch Steward, Resolve, and Clear Resolved History.
- **Matchday Reports (`ExportPanel.jsx`)**: Export timestamped **CSV** (RFC 4180 escaped with formula-injection protection) or **JSON** incident reports.

## Architecture & Tech Stack
- **Frontend (`frontend/`)**: React 18, Vite (dev server on port `3000`), Lucide Icons, Vitest.
- **Backend (`backend/`)**: FastAPI server (`backend/main.py`) exposing `GET /api/health` and serving the production build from `frontend/dist/` on port `8080`.
- **Deployment**: `backend/Dockerfile` and `cloudbuild.yaml` for Cloud Run deployment.
- **Simulation**: Pure deterministic client-side engine (zero `Math.random()`).

## Getting Started

### Frontend Development & Verification
```bash
cd frontend
npm install
npm run dev      # Starts Vite dev server at http://localhost:3000
npm test         # Runs Vitest unit tests
npm run build    # Produces production bundle in frontend/dist/
```

### Backend API & Static Host (Optional)
```bash
cd backend
python -m venv .venv
# Activate .venv, then:
pip install -r requirements.txt
uvicorn main:app --reload --port 8080
pytest
```

- Health check: `GET http://localhost:8080/api/health`
- When `frontend/dist/` exists, the backend serves static assets and the SPA fallback for non-`/api/` routes; unknown `/api/` routes return HTTP `404`.

---
**OPERATIONAL NOTICE**: This system is designed for training and operational planning. Ensure all emergency procedures are validated against local fire and safety regulations.
