# VenueFlow — Illustrated Operator & Staff Training Manual

**Document Version:** 5.0 (Offline Control Room Edition)  
**Target Audience:** Stadium Safety Officers, Perimeter Gate Supervisors, Crowd Stewards, Matchday Police Coordinators  
**Deployment Mode:** 100% Offline Standalone Browser Application (Zero Internet / CDN Dependency)

---

## 1. Operational Purpose & Offline Architecture

Major matchdays and concerts routinely saturate cellular networks outside Indian stadiums. **VenueFlow** executes 100% locally inside the browser using deterministic engineering equations and pre-trained pedestrian-dynamics decision trees (`crowd_physics_model.json`, `108.3 KB`) — requiring **zero internet connectivity, zero cloud APIs, and zero external font servers** during operations.

> **Important Scope Notice:** VenueFlow is designed for **staff training, pre-match gate planning, manual turnstile tally tracking, and incident drill rehearsals**. It is **not** wired to live CCTV cameras or physical turnstile hardware in its standalone configuration. See [Section 5](#5-field-deployment-upgrade-requirements) before integrating into an active live venue.
>
> **Disclaimer:** **VenueFlow is an independent academic and staff-training engineering project and is not affiliated with or endorsed by BCCI, SGSA, NDMA, BMRCL, HMRL, or any cited research institution.**

### Light & Dark Control-Room Modes
Use the **Light / Dark** toggle button in the top navigation bar (persisted offline in `venueflow_theme_v5`):
- **Light Mode (Daytime / Briefing Room):** Crisp `#FFFFFF` cards on a `#F1F5F9` slate canvas for printed briefings, daylight tablets, and classroom walkthroughs.
- **Dark Mode (Dimmed Control Room / Night Match):** Low-glare `#0B1120` canvas with `#111827` panels and high-visibility map corridors/arrows for night operations.

---

## 2. Core Terminology & Safety Standards Table

All operational limits in VenueFlow are hard-encoded from the **UK SGSA Green Guide (6th Ed.)** and **India NDMA Crowd Management Guidelines**.

| Term / Metric | Standard / Limit | Operational Meaning |
| --- | --- | --- |
| **Crowding Density (`people/m²`)** | `< 2.0` Safe · `2.0–3.0` Crowded · `3.0–3.5` Surge · `> 3.5` Danger | Spectators per square meter of usable floor space. **Hard physical jam limit: `5.5 people/m²`** across all rings. |
| **Flow Rate (`people/min`)** | `11/min/lane` (`660/hr/lane`) turnstiles | Maximum steady rate through QR/ticket turnstiles. Closing all gates reports `0 people/min` (`BLOCKED`). |
| **Level Corridor Flow** | `82 people/m/min` | Maximum safe walking flow on flat concourses per meter of effective unobstructed width. |
| **Stair / Vomitory Flow** | `66 people/m/min` | Maximum safe flow on stairs and stepped exits per meter of effective width. |
| **Normal Bowl Egress Target** | `8.0 min` (`2.5–8.0 min` emergency) | Target time to clear seated bowls through vomitory stairs onto concourses/exits. |
| **Zone Ex (Exterior Ring)** | Metro, Bus Plazas, Parking Walkways | Fixed exterior transit/approach geography outside stadium perimeter turnstiles. Cannot be resized by matchday staff. |
| **Time Until Bottleneck (`TTC`)** | `<= 20 min` actionable horizon | Unified countdown across both KPI card and `Zone Control`. Values beyond 20 minutes read **`No Bottleneck Forecast` / `Clear (>20m)`**. |
| **Upstream Spillback** | Enforced hard capacity clamp | When a downstream node reaches `5.5 people/m²` (or full Metro platform back-pressure), flow backs strictly upstream — people are never dropped. |
| **Mass Balance Verified** | `Δ = 0` exact conservation | `HoldPool + ZoneEx + GateBuffers + InTransit + Inside + Exited === TotalDispatched` every tick. |
| **Push Risk (Jostling Pressure)** | `0.10` Watch · `0.15` Warn · `0.21` Critical | Empirical stream-decomposed jostling pressure (`P = ρ · Var(v)`), calibrated from Jülich + Lyon MADRAS overhead trajectories. |

---

## 3. Complete 7-Step Illustrated Staff Walkthrough

### Step 1 — Select Stadium & Review Fixed Geography (`1. Gate Operations`)
Search any of the **260 real Indian stadiums** by name, city, state, or capacity tier (`All`, `Mega`, `Large`, `Medium`, `Small`). Review the read-only **Stadium & Fixed Geography** card:
- **`Exact OSM Gate Layout`**: Verified OpenStreetMap perimeter footprint, gate count, and transit distances (e.g., Rajiv Gandhi International Cricket Stadium Uppal, M. Chinnaswamy Stadium).
- **`Capacity-Scaled Layout`**: Honest indicator when local gate/perimeter nodes are unmapped in public OSM data; areas scale linearly with certified seating capacity.

![Step 1 — Selecting a stadium and reviewing fixed geography](manual/step-01-venue-selection.png)

**Operator Checks:**
1. Confirm **Seating / Safe Cap** and **Nearest Transit** distance (untruncated full station label).
2. Confirm whether the venue has **outer holding pens** or opens directly onto urban footpaths (such as M. Chinnaswamy Stadium).

---

### Step 2 — Configure Bulk Ticket Manifest & Tier Split
Enter pre-match **Total Tickets / Passes Sold** once, estimate any **Unticketed Crowd Outside** (automatically rounded to nearest 50), and adjust the **Ticket-Tier Share (%)** across `General`, `VIP / Pavilion`, `Student`, and `Staff / Pass` — or load a factual **Historical Reference Event** preset.

![Step 2 — Bulk ticket manifest and historical reference event loading](manual/step-02-ticket-manifest.png)

**Operator Checks:**
1. Verify **`Split: 100%`** badge turns green (use **`Normalize to 100%`** if raw percentages do not total 100%).
2. Note the hard rule: if tickets sold exceed certified seating capacity, entry turnstiles lock strictly at `seating_capacity` and excess demand is flagged outside.

---

### Step 3 — Update Outer Crowd Estimates (`±50`) & Wired Turnstile Tallies
Ground police visually estimate crowds outside in rounded increments rather than exact headcounts. Use the compact inline **`[-500] [-50]  ~count (±50)  [+50] [+500]`** buttons for each exterior approach. Supervisors update wired QR turnstile totals (**`Tallied In`**), open/close individual lanes (`−` / `+`), reassign gate tiers (`VIP / Pavilion` → `General Overflow`), or lock/open entire gates.

![Step 3 — Updating outer crowd estimates and gate controls](manual/step-03-outer-crowd-and-gates.png)

**Operator Checks:**
1. Confirm **Turnstile Processing Rate** equals exact `Open Lanes × 11 people/min` (`660/hr/lane`).
2. `Tallied In` is clamped automatically at `ticketsSold <= seating_capacity` so impossible over-entries cannot occur.

---

### Step 4 — Apply Directives & Log Police Radio / PA Orders
Review the single plain-English **`CAUSE → ACTION`** banner at the top of `Gate Operations`. Clicking **`Apply & Log Action`** performs **real state changes**:
- **All Gates Closed:** Opens closed perimeter gates (`>= 4` lanes each).
- **Outer Wave Overload:** Opens a closed reserve gate as `General Overflow`, or transfers `2` idle VIP lanes to a General gate.
- **Unticketed Outer Surge:** Arms the `150m` outer zig-zag ticket filter (synced directly into `Scenario Testing`).
- **Oversold Manifest:** Clamps ticketed count to certified seating capacity.
- **Egress Caution (`> 8 min`):** Arms phased Upper-Deck exit hold.

Log custom police radio or PA instructions in the **Police Radio / PA Override Log** (`max 240 chars`), and click **`Export CSV`** or **`Export JSON`** at any time for an immutable timestamped handover record.

![Step 4 — Applying an SGSA/NDMA directive and logging a radio order](manual/step-04-apply-directive-and-log.png)

---

### Step 5 — Sync to `Scenario Testing` (Light Mode — Enlarged 3-Ring Map)
Click **`Sync & Test Scenario`** to transfer the exact stadium, ticket split, per-gate locks/lanes/tiers, wired `scannedTotal`, `±50` outer estimates, armed tactics, and unified audit log into **`2. Scenario Testing`**.
- The simulator always opens **paused at `T+00:00`** with **`0 Active`** alerts and **`Mass Balance Verified`**.
- Press **`Start Scenario`** (`1x` / `2x` / `5x`) to observe animated thickness-scaled directional flow arrows across the **enlarged 3-Ring Stadium Flow Map**.
- Click any exterior approach, gate box, or inner bowl/concourse section to inspect live crowding, speed, push risk, and unified **`<= 20 min` Time Until Bottleneck** inside **`Zone Control`**.

![Step 5 — Scenario Testing in Light Mode with enlarged 3-Ring Map](manual/step-05-scenario-map-light.png)

**Phase Switching Tip:** During `Pre-Match Surge`, spectators stay seated inside (`Exited = 0`). If you test `Post-Match Egress` or `Emergency Evacuation` and then click back to `Pre-Match Surge`, an amber notice prompts you to click **`Reset to Pre-Match Ingress`** to reload a fresh matchday crowd.

---

### Step 6 — Switch to Dark Mode, Inject Disruptions & Deploy Lagged Tactics
Toggle **Dark Mode** in the top header for night control-room operations. Open the **`Tactics & Disruptions`** tab in the right dock:
- Trigger realistic disruptions (`QR Outage`, `Fallen Spectator`, `Counter-Flow`, `Double Train`, `Metro Back-Pressure`).
- Deploy police/steward tactics — each includes a **realistic `1.5–3.0 min` setup lag** (plus **`3.5 min` real exterior walking time** for PA reroutes; zero instant teleportation).
- **`VIP / Manual QR`** physically transfers idle lanes from VIP gates (`Gate D/E`, retaining at least `2` lanes/gate) onto congested gates (`Gate A/B`) without inventing phantom turnstiles.

![Step 6 — Dark Mode control-room view with disruptions and lagged tactics](manual/step-06-tactics-and-disruptions-dark.png)

---

### Step 7 — Manage Incidents, Expand Full Zone Table & Export Audit Report
Switch to the **`Incidents`** tab to acknowledge alerts, dispatch stewards/RAMT teams, or resolve incidents with an audit note. Expand the bottom **`Detailed Zone Table, Crowding Chart & Fixed Venue Geo`** accordion to inspect the full unclipped **9-zone table**, crowding/push-risk trend chart, and fixed OSM venue specs. Click **`Export CSV`** or **`Export JSON`** to save the complete safety officer report offline.

![Step 7 — Incidents tab, expanded zone table/chart, and audit export](manual/step-07-incidents-and-audit-export.png)

---

## 4. Tactical Emergency Response Matrix

| Disruption / Bottleneck | Primary Indicator | Recommended Tactical Lever | Deployment Lag | Expected Physical Relief |
| --- | --- | --- | --- | --- |
| **QR Scanner Breakdown** | Gate badge `QR!`, queue > 15m | **VIP / Manual QR** (transfers idle VIP lanes from D/E to A/B) | `2.0 min` | Restores turnstile flow and clears scanner stall while conserving total lanes. |
| **Double-Train Metro Wave** | Zone Ex `> 3.0 people/m²` | **Zig-Zag Hold (150m)** in Zone Ex | `2.0 min` | Caps burst arrival rate through serpentine `1.8m` chute (`119/min`). |
| **Unticketed Outer Surge** | Banner: `UNTICKETED OUTER SURGE` | **Zig-Zag Ticket Filter (150m)** (keep bypass gates **LOCKED**) | `1.5–2.0 min` | Separates valid ticket holders outside before turnstiles jam. |
| **Opposing Counter-Flow** | High `Push Risk` + stalled concourse | **One-Way Loop** | `1.5 min` | Eliminates opposing momentum (`C_t -> 0.02`) and restores free flow. |
| **Fallen Spectator / Pinch** | North Concourse `BLOCKED` | **RAMT Team** (Medical & Police) | `3.0 min` | Clears 45% width obstruction and stabilizes velocity turbulence. |
| **Overloaded North Gates** | Gates A/B wait > 15m, D/E quiet | **PA Reroute Walk** | `1.5m` setup + `3.5m` walk | Shifts 45% of arriving crowd safely to quieter gates with zero teleportation. |
| **Post-Match Metro Back-Pressure** | Metro `FULL` / upstream spillback | **Phased Deck Hold** | `1.5 min` | Throttles Upper Deck stair outflow by 55% to prevent concourse crush. |
| **Perimeter Security Threat** | External threat / breach | **Invacuation Lock** | `2.5 min` | Seals perimeter gates and holds spectators safely inside protected bowl sectors. |

---

## 5. Field-Deployment Upgrade Requirements

VenueFlow is ready **today** for offline staff training, tabletop emergency exercises, and manual pre-match gate planning. Upgrading for **live automated field control** inside an active stadium requires:
1. **Certified Architectural Floor Plans:** Replace public OSM / capacity-scaled schematics with laser-surveyed CAD/BIM widths for every vomitory stair, corridor, turnstile bank, and holding pen.
2. **Wired Turnstile Integration:** Connect directly to local LAN turnstile controllers for real-time validated ingress/egress headcounts (zero internet dependency).
3. **Calibrated CCTV Crowd Counting:** Integrate privacy-safe overhead pedestrian density feeds calibrated to each camera's perspective matrix.
4. **Formal Authority Sign-Off:** Review and certify all tactical holds, invacuation sectors, and evacuation caps with local police, fire services, and NDMA authorities.

---

*Data attribution, experiment DOIs, scientific literature, and open-source software credits: [`CREDITS.md`](../CREDITS.md) · Project overview: [`README.md`](../README.md)*
