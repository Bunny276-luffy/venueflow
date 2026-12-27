# Credits, Data Attribution & Scientific References

**VenueFlow** is an independent academic and staff-training engineering project built on open-access empirical pedestrian-dynamics datasets, peer-reviewed crowd-physics literature, public geospatial/transit data, published safety guidelines, and open-source software. We gratefully acknowledge every researcher, research group, public agency, and open-data contributor whose work made this project possible.

> **Disclaimer:** **VenueFlow is an independent academic and staff-training engineering project and is not affiliated with or endorsed by BCCI, SGSA, NDMA, BMRCL, HMRL, or any cited research institution.**

---

## 1. Empirical Pedestrian Trajectory & Crowd-Physics Datasets

### A. Forschungszentrum Jülich — Pedestrian Dynamics Data Archive (`ped.fz-juelich.de`)
**Institution:** Institute for Advanced Simulation (IAS-7 — Civil Safety Research), Forschungszentrum Jülich GmbH, Germany (`ROR: 02nv7yv05`), in collaboration with University of Wuppertal (`ROR: 00613ak93`) and University of Cologne (`ROR: 00rcxh774`).  
**Archive Portal:** [https://ped.fz-juelich.de/da/](https://ped.fz-juelich.de/da/)  
**License:** Creative Commons Attribution 4.0 International (**CC BY 4.0**) — *per archive publication metadata.*

The table below lists the **exact** experiment archives ingested into VenueFlow's ML training pipeline (`ml/train_crowd_physics.py`, `ml/download_manifest.json`), with authors and DOIs taken verbatim from each downloaded `*_metadata.json` file:

| Ingested Regime(s) | Archive Title | DOI | Authors (from archive metadata) |
| --- | --- | --- | --- |
| `rotunde_2005_bottleneck` | *Bottleneck, Rotunde* (`2005.12.07`) | [`10.34735/ped.2005.2`](https://doi.org/10.34735/ped.2005.2) | Armin Seyfried, Maik Boltes, Bernhard Steffen, Tobias Rupprecht |
| `corridor2_singlefile`, `corridor2_singlefile_cam2` | *Single file movement, Caserne* (`2006.11.27`, Düsseldorf) | [`10.34735/ped.2006.1`](https://doi.org/10.34735/ped.2006.1) | Armin Seyfried, Maik Boltes, Bernhard Steffen, Tobias Rupprecht, Andreas Schadschneider *(listed as `Schadschneier` in raw metadata)*, Andreas Winkens |
| `hermes_bottleneck` | *Pedestrian flow through a bottleneck* (`2009.05.12`, Düsseldorf Messe Hermes) | [`10.34735/ped.2009.6`](https://doi.org/10.34735/ped.2009.6) | Armin Seyfried, Maik Boltes, Stefan Holl, Tobias Rupprecht, Andreas Winkens |
| `corridor_bidir_asym` | *Bidirectional flow, ordered destination, asymmetric flow rate* (`2009.05.12`) | [`10.34735/ped.2009.10`](https://doi.org/10.34735/ped.2009.10) | Armin Seyfried, Maik Boltes, Stefan Holl, Tobias Rupprecht, Andreas Winkens |
| `corridor_bidir_sym` | *Bidirectional flow, ordered destination, symmetric flow rate* (`2009.05.12`) | [`10.34735/ped.2009.11`](https://doi.org/10.34735/ped.2009.11) | Armin Seyfried, Maik Boltes, Stefan Holl, Tobias Rupprecht, Andreas Winkens |
| `corridor_bidir_free` | *Bidirectional flow, free choice of destination* (`2009.05.12`) | [`10.34735/ped.2009.12`](https://doi.org/10.34735/ped.2009.12) | Armin Seyfried, Maik Boltes, Stefan Holl, Tobias Rupprecht, Andreas Winkens |
| `corridor_unidir_closed` | *Unidirectional flow, closed boundary condition* (`2009.05.12`) | [`10.34735/ped.2009.13`](https://doi.org/10.34735/ped.2009.13) | Armin Seyfried, Maik Boltes, Stefan Holl, Tobias Rupprecht, Andreas Winkens |
| `corridor_unidir_open` | *Unidirectional flow, open boundary conditions* (`2009.05.12`) | [`10.34735/ped.2009.14`](https://doi.org/10.34735/ped.2009.14) | Sina Feldmann, Armin Seyfried, Stefan Holl, Tobias Rupprecht, Andreas Winkens |
| `crossing_120` | *Crossing, 120 degree angle* (`2013.06.19`, BaSiGo) | [`10.34735/ped.2013.3`](https://doi.org/10.34735/ped.2013.3) | Armin Seyfried, Maik Boltes, Stefan Holl, Wolfgang Mehner |
| `crossing_90` | *Crossing, 90 degree angle* (`2013.06.19`, BaSiGo) | [`10.34735/ped.2013.4`](https://doi.org/10.34735/ped.2013.4) | Armin Seyfried, Maik Boltes, Stefan Holl, Wolfgang Mehner |
| `croma_2021_bottleneck` | *CroMa Crowd Management Bottleneck Experiments* (`2021.10.08`, Mitsubishi Electric Hall, Düsseldorf) | [`ped.fz-juelich.de/experiments/2021.10.08_Duesseldorf_MEH_CroMa`](https://ped.fz-juelich.de/experiments/2021.10.08_Duesseldorf_MEH_CroMa/data/2021bottleneck/2021bottleneck_trajecories_txt.zip) | Ann Katrin Boomers, Maik Boltes, Juliane Adrian, Mira Beermann, Mohcine Chraibi, Sina Feldmann, Frank Fiedrich, Niklas Frings, Arne Graf, Alica Kandler, Helena Lügering, Armin Seyfried, Anna Sieben *(CroMa project consortium: Forschungszentrum Jülich, University of Wuppertal, Ruhr-Universität Bochum)* |

---

### B. Lyon MADRAS Outdoor Mass-Event Dataset (*Fête des Lumières*, Lyon, France)
- **Title:** *Dense Crowd Dynamics and Pedestrian Trajectories: A Multiscale Field Study at the Fête des Lumières in Lyon*
- **Creators:** Oscar Dufour, Huu-Tu Dang, Jakob Cordes, Raphael Korbmacher, Benoit Gaudou, Mohcine Chraibi, Alexandre Nicolas, and Antoine Tordeux *(French-German **MADRAS** project)*
- **Repository / DOI:** Zenodo — [`10.5281/zenodo.13830435`](https://doi.org/10.5281/zenodo.13830435)
- **Ingested File:** `Data_Madras.zip` (`TopView_trajectories/TopView_*.txt`, 9 runs, 650 sliding windows)
- **License:** Creative Commons Attribution 4.0 International (**CC BY 4.0**)

---

## 2. Foundational Crowd-Dynamics & Bottleneck-Physics Literature

- **Crowd Turbulence, Velocity Variance & Crowd Pressure ($P = \rho \cdot \text{Var}(v)$):**  
  Helbing, D., Johansson, A., & Al-Abideen, H. Z. (2007). *Dynamics of crowd disasters: An empirical study.* **Physical Review E**, 75(4), 046109. DOI: [`10.1103/PhysRevE.75.046109`](https://doi.org/10.1103/PhysRevE.75.046109)
- **Fundamental Pedestrian Speed–Density Baseline:**  
  Weidmann, U. (1993). *Transporttechnik der Fussgänger — Transporttechnische Eigenschaften des Fussgängerverkehrs (Literaturauswertung).* Schriftenreihe des IVT Nr. 90 (2nd ed.), Institute for Transport Planning and Systems, ETH Zurich. DOI: [`10.3929/ethz-a-000687810`](https://doi.org/10.3929/ethz-a-000687810)
- **Pedestrian Level-of-Service (LoS A–F) Thresholds:**  
  Fruin, J. J. (1971). *Pedestrian Planning and Design.* Metropolitan Association of Urban Designers and Environmental Planners (MAUDEP), New York.
- **Competitive Bottleneck Arching & "Faster-is-Slower" Clogging Dynamics:**  
  Zuriguel, I., Parisi, D. R., Hidalgo, R. C., Lozano, C., Janda, A., Gago, P. A., Peralta, J. P., Ferrer, L. M., Pugnaloni, L. A., Clément, É., Maza, D., Pagonabarraga, I., & Garcimartín, A. (2014). *Clogging transition of many-particle systems flowing through bottlenecks.* **Scientific Reports**, 4, 7324. DOI: [`10.1038/srep07324`](https://doi.org/10.1038/srep07324)

---

## 3. Geospatial, Stadium Catalog & Public Transit Data Providers

- **OpenStreetMap Contributors:**  
  Stadium perimeter polygons, gate/entrance nodes, urban footways, bus stops, parking areas, and surrounding transit infrastructure extracted via `southern-zone-latest.osm.pbf` (Geofabrik) and the Overpass API.  
  URL: [https://www.openstreetmap.org/copyright](https://www.openstreetmap.org/copyright) · License: Open Database License (**ODbL 1.0**)
- **Wikimedia Foundation / Wikidata Contributors:**  
  Structured capacities (`P1083`), geographic coordinates (`P625`), administrative locations, and sport classifications supporting the 260-venue All-India stadium catalog (`frontend/src/data/india_stadiums_catalog.json`).  
  URL: [https://www.wikidata.org/](https://www.wikidata.org/) · License: **CC0 1.0 Universal (Public Domain Dedication)**
- **Bangalore Metro Rail Corporation Limited (`BMRCL`) — Namma Metro GTFS:**  
  Ingested via community/MobilityData mirror [`Vonter/bmrcl-gtfs`](https://github.com/Vonter/bmrcl-gtfs) (referenced on Mobility Database as `mdb-3634`, `bmrcl.zip`) for Cubbon Park, Vidhana Soudha, and MG Road station headways near M. Chinnaswamy Stadium.
- **L&T Metro Rail (Hyderabad) Limited (`LTMRHL` / `HMRL`):**  
  Published monthly ridership range (`1.24–1.46 crore/month`) and typical peak/matchday headway bounds used for Rajiv Gandhi International Cricket Stadium, Uppal (with a drop-in GTFS loader slot at [`data/gtfs/hmrl/`](data/gtfs/hmrl/README.md)).

---

## 4. Regulatory Safety Standards & Public Disaster-Inquiry Sources

- **UK Sports Grounds Safety Authority (`SGSA`):**  
  *Guide to Safety at Sports Grounds ("Green Guide", 6th Edition).* Source of hard-encoded turnstile throughput (`660 people/turnstile/hour` = `11/min/lane`), level corridor flow (`82 people/m/min`), stair flow (`66 people/m/min`), normal bowl egress (`8.0 min`), and standing-density limits (`4.7–5.0 people/m²`).  
  URL: [https://sgsa.org.uk/greenguide/](https://sgsa.org.uk/greenguide/)
- **National Disaster Management Authority (`NDMA`), Government of India:**  
  *Managing Crowds at Events and Venues of Mass Gathering* (2014). Guidelines for Indian mass-gathering risk planning, queuing barricades, and multi-agency emergency coordination.  
  URL: [https://ndma.gov.in/](https://ndma.gov.in/)
- **Peer-Reviewed Indian Crowd-Disaster Research:**  
  Illiyas, F. T., Mani, S. K., Pradeepkumar, A. P., & Mohan, K. (2013). *Human stampedes during religious festivals: A comparative review of mass gathering emergencies in India.* **International Journal of Disaster Risk Reduction**, 5, 10–18. DOI: [`10.1016/j.ijdrr.2013.09.003`](https://doi.org/10.1016/j.ijdrr.2013.09.003)
- **Event & Incident Reference Sources (`india_stadium_events.json`):**  
  All 20 historical Indian stadium event and crowd-incident records carry direct `source_url` / `source_label` citations linking to the ICC Men's Cricket World Cup 2023 archive and Wikipedia reference summaries of public match attendance and inquiry reports (including the June 4, 2025 Bengaluru stampede, 1980 Eden Gardens derby tragedy, and 2024 T20 World Cup victory parade).

---

## 5. Open-Source Software Stack

| Component | Purpose | License |
| --- | --- | --- |
| **React** (`18.x`) | Browser UI library | MIT |
| **Vite** (`5.x`) | Frontend dev server & production bundler | MIT |
| **Vitest** (`1.x`) & **Testing Library** | Frontend unit & integration tests | MIT |
| **Lucide Icons** (`lucide-react`) | Crisp offline SVG icons | ISC |
| **Python** (`3.x`) | Data ingestion, ML training & test runner | PSF |
| **scikit-learn** | `HistGradientBoosting` (`monotonic_cst`) & evaluation | BSD-3-Clause |
| **NumPy** & **SciPy** | Vectorized kinematics & `cKDTree` spatial density | BSD-3-Clause |
| **pandas** | Trajectory windowing & relational curation | BSD-3-Clause |
| **FastAPI** & **Uvicorn** | Optional static/health API host (`backend/`) | MIT / BSD-3-Clause |
| **Playwright** | Headless Chrome audit & manual screenshot capture | Apache-2.0 |

---

*See also: [`README.md`](README.md) · [`docs/OPERATOR_MANUAL.md`](docs/OPERATOR_MANUAL.md)*
