"""Parse real BMRCL Namma Metro GTFS (mdb-3634) schedules around Cubbon Park & MG Road stations
and merge with published HMRL headway bounds (plus optional HMRL GTFS drop-in slot).

Writes transit_profiles.json to both ml/ and frontend/src/engine/.
"""
from __future__ import annotations

import csv
import io
import json
import zipfile
from collections import defaultdict
from pathlib import Path

BMRCL_ZIP = Path(r"F:\VENUEFLOW_DATA\gtfs\bmrcl\bmrcl.zip")
BMRCL_FALLBACK = Path(r"F:\FIXPROJECT\venueflow-main\data\gtfs\bmrcl\bmrcl.zip")
HMRL_ZIP = Path(r"F:\FIXPROJECT\venueflow-main\data\gtfs\hmrl\hmrl.zip")

OUT_PATHS = [
    Path(r"F:\FIXPROJECT\venueflow-main\frontend\src\engine\transit_profiles.json"),
]


def to_seconds(hms: str) -> int:
    h, m, s = [int(x) for x in hms.strip().split(":")]
    return h * 3600 + m * 60 + s


def compute_station_headways(zpath: Path, name_keywords: list[str]) -> dict:
    with zipfile.ZipFile(zpath, "r") as zf:
        stops = {}
        with zf.open("stops.txt") as f:
            reader = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
            for row in reader:
                nm = (row.get("stop_name") or "").strip()
                low = nm.lower()
                if any(kw in low for kw in name_keywords):
                    stops[row["stop_id"]] = {
                        "stop_id": row["stop_id"],
                        "stop_name": nm,
                        "lat": float(row["stop_lat"]) if row.get("stop_lat") else None,
                        "lon": float(row["stop_lon"]) if row.get("stop_lon") else None,
                    }

        trip_service = {}
        if "trips.txt" in zf.namelist():
            with zf.open("trips.txt") as f:
                reader = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
                for row in reader:
                    trip_service[row["trip_id"]] = (row.get("service_id", ""), row.get("direction_id", "0"))

        arrivals = defaultdict(list)
        with zf.open("stop_times.txt") as f:
            reader = csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))
            for row in reader:
                sid = row["stop_id"]
                if sid not in stops:
                    continue
                t_str = row.get("departure_time") or row.get("arrival_time")
                if not t_str:
                    continue
                try:
                    sec = to_seconds(t_str)
                except Exception:
                    continue
                svc, direc = trip_service.get(row.get("trip_id", ""), ("", "0"))
                arrivals[(stops[sid]["stop_name"], svc, direc)].append(sec)

        # Pick the richest service_id per station name
        station_summaries = {}
        by_name = defaultdict(list)
        for (sname, svc, direc), secs in arrivals.items():
            by_name[sname].append((len(secs), svc, direc, sorted(set(secs))))

        for sname, combos in by_name.items():
            combos.sort(reverse=True)
            best_len, best_svc, best_dir, secs = combos[0]
            # Evening matchday ingress window (17:00 - 20:00) and post-match egress (22:00 - 23:30)
            evening = [s for s in secs if 17 * 3600 <= s <= 20 * 3600]
            late = [s for s in secs if 21 * 3600 + 30 * 60 <= s <= 23 * 3600 + 30 * 60]
            all_gaps = [(secs[i + 1] - secs[i]) / 60.0 for i in range(len(secs) - 1) if 1.0 <= (secs[i + 1] - secs[i]) / 60.0 <= 40.0]
            eve_gaps = [(evening[i + 1] - evening[i]) / 60.0 for i in range(len(evening) - 1) if 1.0 <= (evening[i + 1] - evening[i]) / 60.0 <= 40.0]
            late_gaps = [(late[i + 1] - late[i]) / 60.0 for i in range(len(late) - 1) if 1.0 <= (late[i + 1] - late[i]) / 60.0 <= 40.0]

            # Also build a compact 18:00-19:00 pulse offset list (minutes from 18:00)
            pulse_offsets = sorted({round((s - 18 * 3600) / 60.0, 2) for s in secs if 18 * 3600 <= s <= 19 * 3600})

            station_summaries[sname] = {
                "service_id": best_svc,
                "direction_id": best_dir,
                "daily_departures_one_dir": best_len,
                "median_headway_min": round(sorted(all_gaps)[len(all_gaps) // 2], 2) if all_gaps else None,
                "peak_evening_headway_min": round(sorted(eve_gaps)[len(eve_gaps) // 2], 2) if eve_gaps else None,
                "peak_evening_min_gap_min": round(min(eve_gaps), 2) if eve_gaps else None,
                "late_egress_headway_min": round(sorted(late_gaps)[len(late_gaps) // 2], 2) if late_gaps else None,
                "evening_pulse_offsets_min": pulse_offsets[:20],
            }

        # Count total stops & routes in GTFS
        route_count = 0
        if "routes.txt" in zf.namelist():
            with zf.open("routes.txt") as f:
                route_count = max(0, sum(1 for _ in f) - 1)

        return {
            "feed_file": str(zpath),
            "route_count": route_count,
            "matched_stops": list(stops.values()),
            "station_summaries": station_summaries,
        }


def main() -> None:
    bmrcl_path = BMRCL_ZIP if BMRCL_ZIP.exists() else BMRCL_FALLBACK
    bmrcl_info = None
    if bmrcl_path.exists():
        print(f"Parsing BMRCL GTFS: {bmrcl_path}")
        bmrcl_info = compute_station_headways(bmrcl_path, ["cubbon park", "mahatma gandhi", "mg road", "vidhana soudha"])
        print(json.dumps(bmrcl_info["station_summaries"], indent=2))
    else:
        print("WARN: BMRCL GTFS zip not found yet.")

    hmrl_info = {
        "mode": "published_bounds_with_gtfs_loader_slot",
        "gtfs_slot_path": "data/gtfs/hmrl/hmrl.zip",
        "gtfs_loaded": HMRL_ZIP.exists(),
        "published_ridership_crore_per_month": [1.24, 1.46],
        "source_note": "L&T Metro Rail (Hyderabad) published monthly ridership band (1.24-1.46 crore/month) and typical peak/IPL headway bounds.",
        "normal_peak_headway_min": 5.0,
        "matchday_burst_headway_min": 3.5,
        "estimated_pax_per_train_pulse": 950,
    }
    if HMRL_ZIP.exists():
        hmrl_info["gtfs_parsed"] = compute_station_headways(HMRL_ZIP, ["stadium", "uppal", "ngri"])

    result = {
        "bmrcl_mdb_3634": bmrcl_info,
        "hmrl_uppal": hmrl_info,
    }
    for out_p in OUT_PATHS:
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(f"Wrote {out_p}")


if __name__ == "__main__":
    main()
