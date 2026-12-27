# VenueFlow — 100% Offline Stadium Crowd Safety & Gate Operations Platform

**VenueFlow** is a **100% offline, standalone browser** stadium crowd safety platform featuring **instant Light & Dark Mode** (Daytime Briefing Room / Night Control Room), **two tightly synced workspaces** (`1. Gate Operations` and `2. Scenario Testing`), an **enlarged 3-Ring Stadium Flow & Spillback Map**, zero external CDN/API requests, zero `Math.random()` noise, hard physical jam-density ceilings (`5.5 people/m²`), exact global mass conservation (`Δ = 0`), strict ticketed vs. unticketed perimeter separation, and native JSON crowd-physics ensembles trained on real **Forschungszentrum Jülich** (`12` regimes) + **Lyon MADRAS** overhead pedestrian trajectories.

> **New:** Read the full **[Illustrated Operator & Staff Training Manual (`docs/OPERATOR_MANUAL.md`)](docs/OPERATOR_MANUAL.md)** (7 real step-by-step live screenshots, SGSA/NDMA standards table, and tactical emergency response matrix) — also accessible offline inside the app via the **`Manual`** header button.

---

## Light & Dark Control-Room Screenshots

### Workspace 1 — Gate Operations (Light Mode)
![Workspace 1 — Gate Operations (Light Mode)](docs/screenshots/01-gate-operations-light.png)

### Workspace 2 — Scenario Testing (Enlarged 3-Ring Map — Light & Dark Modes)
![Workspace 2 — Scenario Testing (Light Mode)](docs/screenshots/02-scenario-testing-light.png)

![Workspace 2 — Scenario Testing (Dark Mode)](docs/screenshots/03-scenario-testing-dark.png)

---

## Intended Use: Staff Training & Field-Deployment Requirements

1. **Ready Today for Training & Offline Planning:** VenueFlow is built to **train stadium safety officers, stewards, and police teams** on crowd-crush prevention, outer `Zone Ex` transit surges, SGSA/NDMA thresholds, and realistic tactical intervention timing — and can be used offline today as a manual pre-match gate planner and turnstile tally calculator.
2. **Requirements for Live Automated Field Control:** Deploying VenueFlow for live automated crowd control inside an active stadium requires site-specific engineering upgrades:
   - Certified laser-surveyed CAD/BIM architectural floor plans (replacing public OSM / capacity-scaled schematics),
   - Direct wired LAN integration with physical turnstile controllers,
   - Calibrated live CCTV overhead crowd-counting feeds, and
   - Formal sign-off from local police, fire services, and disaster-management (NDMA) authorities.

> **Disclaimer:** **VenueFlow is an independent academic and staff-training engineering project and is not affiliated with or endorsed by BCCI, SGSA, NDMA, BMRCL, HMRL, or any cited research institution.**

---

## Quick-Start Operator Workflow

| Workspace | Purpose |
| --- | --- |
| **1. Gate Operations** *(Default)* | Select any of **260 real Indian stadiums**, enter a **one-time Bulk Ticket Manifest** (`Split: 100%` check + unticketed outer estimate rounded to nearest 50), adjust compact **`[-500] [-50]  ~count (±50)  [+50] [+500]`** police outer estimates, update wired turnstile tallies and manual lane/tier locks, click **`Apply & Log Action`** to execute real gate/filter updates, and export `CSV / JSON` Police Radio logs. |
| **2. Scenario Testing** *(Single-Viewport)* | Click **`Sync & Test Scenario`** (clean start at `T+00:00`, `0 Active` alerts, `Mass Balance Verified`). Use **`Map Left`** (enlarged 3-Ring Stadium Flow Map) + **`3-Tab Operational Dock Right`** (`Zone Control`, `Tactics & Disruptions`, `Incidents`) + collapsible **`Detailed Zone Table, Crowding Chart & Fixed Venue Geo`** bottom drawer. Switch **Light / Dark** modes anytime (persisted offline in `venueflow_theme_v5`). |

---

## Physics Invariants & Safety Guarantees

- **Hard Jam-Density Ceiling (`5.5 people/m²`):** Enforced across all 3 rings (`Zone Ex`, `Gate Aprons`, `Concourses`, `Bowls`). Overflow spills strictly upstream.
- **Exact Global Mass Conservation (`Δ = 0`):** `ExternalHoldPool + ZoneEx + GateBuffers + InTransitReroutes + Concourses + Bowl + SafelyExited === TotalDispatched`.
- **Ingress Zero-Drain Protection:** During `Pre-Match Surge` / `Normal Ingress`, spectators remain seated inside (`Exited === 0`); only `Post-Match Egress` / `Emergency Evacuation` drain outward. Switching back to ingress after an egress phase displays an explicit reset prompt.
- **Unified `<= 20 min` Time Until Bottleneck (`TTC`):** Shared cap across engine (`regulatory_caps.js`), top KPI strip, and `Zone Control` (`No Bottleneck Forecast` / `Clear (>20m)` beyond 20 minutes).
- **Lane-Conserving Tactics (`VIP / Manual QR`):** Reclaims idle lanes from VIP gates (`gate-d` / `gate-e`, retaining `>= 2` lanes/gate) onto congested `gate-a` / `gate-b` — zero phantom lanes created.
- **Clean `localStorage` Persistence (`v5`):** Purges legacy `v3/v4` alert keys; persists Gate Operations (`venueflow_ops_state_v5`), alerts (`venueflow_alert_history_v5`), and theme (`venueflow_theme_v5`).

---

## Honest ML Retraining (`HistGradientBoosting` + `monotonic_cst`)

Trained by [`ml/train_crowd_physics.py`](ml/train_crowd_physics.py) on **9,168** sliding windows across **172** real **Jülich** (`12` regimes incl. `corridor2` cam1/cam2 & `rotunde_2005_bottleneck`) + **Lyon MADRAS** (`10.5281/zenodo.13830435`) trajectory runs (`111` Train / `26` Cal / `35` Test, **`0 / 0 / 0` overlap**), exported to [`crowd_physics_model.json`](frontend/src/engine/crowd_physics_model.json) (`108.3 KB`, schema `3.0`).

- **Pure Native Monotonicity:** `rawSpeedUpJumps = 0`, `rawEtaUpJumps = 0`, `rawProbDips = 0`; exact raw Python↔JS tree parity (`0.0` on `speed`/`var_v`/`eta`, `3.47e-18` on `prob`).
- **Pure ML Below `3.8 people/m²`:** Smooth cubic blend only across `[3.8, 5.5]` into physical standstill (`0.10 m/s`, `η = 0.22`, `risk = 0.97`).

| Target (Held-Out Unseen Runs) | Ensemble (`monotonic_cst` HGB) | Baseline | Conformal 90% Coverage |
| --- | :---: | :---: | :---: |
| Mean Speed $\hat{v}$ (m/s) | **MAE `0.0551` / RMSE `0.0858` / R² `0.9539`** | Weidmann 1D: `MAE 0.2569 / RMSE 0.3948 / R² 0.0221` | — |
| Stream-Decomposed Jostling `Var(v)` | **MAE `0.0191` / RMSE `0.0327` / R² `0.7166`** | Train-Mean: `MAE 0.0416 / R² -0.0017` | **`90.02%`** (`+0.0247` offset) |
| Throughput Efficiency $\eta \in (0,1]$ | **MAE `0.1187` / RMSE `0.1651` / R² `0.6879`** | Train-Mean: `MAE 0.2674 / R² -0.0219` | — |
| Physical Crush-Surge Probability | **AUC `0.9947` / Brier `0.0260` / ECE `0.0108`** | Density-Only: `AUC 0.9937 / Brier 0.0311 / ECE 0.0203` | — |

---

## Connected All-India Datasets & Deployment
- **`india_stadiums_master` (`260` venues):** `9 / 13` official anchors carry verified OSM way/relation IDs (`Uppal`, `Chinnaswamy`, `Narendra Modi`, `Eden Gardens`, `Salt Lake`, `JLN Delhi`, `DY Patil`, `Ekana`, `Greenfield`); `4` anchors hit temporary Overpass `429`/SSL timeouts; `202 / 260` carry `lat`/`lon` (`58` missing due to Wikidata outage HTTP 429). Every stadium carries a `data_confidence` tag.
- **`india_stadium_events_incidents` (`20` events):** SQLite `PRAGMA foreign_key_check;` = `0` violations; **all `20 / 20` carry verifiable `source_url` & `source_label` citations.**
- **BMRCL Namma Metro GTFS (`mdb-3634`):** Real `4.55 min` peak evening headway; HMRL Uppal slot at [`data/gtfs/hmrl/`](data/gtfs/hmrl/README.md).
- **Minimal Bundle & Deploy Config:** Only `react`, `react-dom`, and `lucide-react` runtime deps. Root [`vercel.json`](vercel.json) builds and serves `frontend/dist` directly.

---

## Verification Summary

```bash
python -m pytest ml/tests backend/tests -v
cd frontend && npm test && npx tsc --noEmit && npm run build
```

- **Pytest (`ml/tests` + `backend/tests`):** **`11 / 11` passed** (leakage, Python↔JS tree parity `< 1e-6`, strict monotonicity, `20/20 source_url`, `260/260 data_confidence`).
- **Vitest (`frontend`):** **`12 / 12` passed** (`simulation.test.js` 11/11 + `App.test.jsx` 1/1, including ingress `Exited === 0`, unified `<= 20m` TTC, Light/Dark theme persistence, and Operator Manual modal).
- **TypeScript (`npx tsc --noEmit`) & Vite Build:** Exit `0`, zero errors.
- **Playwright Live Audit (`1440×900` Light + Dark):** `0` horizontal overflow, `0` CSS/JSX/SVG text `< 12px`, **`0` external network requests**, `0` console errors, `0` page errors.

---

## Credits, Data Attribution & Scientific References

Full experiment-by-experiment DOIs, authors from archive metadata, licenses, and open-source software attributions are documented in **[`CREDITS.md`](CREDITS.md)**:

- **Empirical Crowd Datasets:** Forschungszentrum Jülich Pedestrian Dynamics Data Archive (`ped.fz-juelich.de`, CC BY 4.0 — 10 exact `10.34735/ped.*` DOIs + CroMa 2021) and Lyon MADRAS *Fête des Lumières* dataset ([`10.5281/zenodo.13830435`](https://doi.org/10.5281/zenodo.13830435), CC BY 4.0).
- **Foundational Literature:** Helbing, Johansson & Al-Abideen (2007, [`10.1103/PhysRevE.75.046109`](https://doi.org/10.1103/PhysRevE.75.046109)), Weidmann (1993, [`10.3929/ethz-a-000687810`](https://doi.org/10.3929/ethz-a-000687810)), Fruin (1971), Zuriguel et al. (2014, [`10.1038/srep07324`](https://doi.org/10.1038/srep07324)), and Illiyas et al. (2013, [`10.1016/j.ijdrr.2013.09.003`](https://doi.org/10.1016/j.ijdrr.2013.09.003)).
- **Geospatial & Transit Data:** OpenStreetMap Contributors (`ODbL 1.0`), Wikimedia / Wikidata Contributors (`CC0 1.0`), BMRCL Namma Metro GTFS (`Vonter/bmrcl-gtfs` / `mdb-3634`), and published HMRL / LTMRHL ridership bounds.
- **Safety Standards & Software:** UK SGSA *Green Guide (6th Ed.)*, NDMA *Managing Crowds at Events and Venues of Mass Gathering (2014)*, plus React, Vite, Vitest, Lucide Icons, Python, scikit-learn, NumPy, SciPy, and FastAPI.

> **VenueFlow is an independent academic and staff-training engineering project and is not affiliated with or endorsed by BCCI, SGSA, NDMA, BMRCL, HMRL, or any cited research institution.**
