"""Fast two-pass extractor for real immutable physical geography around:
  - Rajiv Gandhi International Cricket Stadium, Uppal (Hyderabad)
  - M. Chinnaswamy Stadium (Bengaluru)
from F:\\EVAKUATOR_SOUTH_INDIA_DATA\\osm\\southern-zone-latest.osm.pbf using pyosmium FileProcessor.

Pass 1: Grab node IDs inside the two 1.4 km bounding boxes (nodes + metadata).
Pass 2: Only inspect ways referencing a matched node ID (native C++ speed, < 25s).
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

sys.path.insert(0, r"F:\EVAKUATOR_SOUTH_INDIA_DATA\pylib")
import osmium  # noqa: E402

PBF_PATH = Path(r"F:\EVAKUATOR_SOUTH_INDIA_DATA\osm\southern-zone-latest.osm.pbf")
OUT_PATHS = [
    Path(r"F:\FIXPROJECT\venueflow-main\frontend\src\engine\stadium_geography.json"),
    Path(r"F:\VENUEFLOW_DATA\osm\stadium_geography.json"),
]

STADIUMS = {
    "uppal": {
        "name": "Rajiv Gandhi International Cricket Stadium, Uppal",
        "city": "Hyderabad, Telangana",
        "center_lat": 17.4065,
        "center_lon": 78.5505,
        "radius_m": 1200.0,
        "bbox": (17.394, 78.538, 17.419, 78.563),
    },
    "chinnaswamy": {
        "name": "M. Chinnaswamy Stadium",
        "city": "Bengaluru, Karnataka",
        "center_lat": 12.9788,
        "center_lon": 77.5996,
        "radius_m": 1200.0,
        "bbox": (12.966, 77.587, 12.991, 77.612),
    },
}


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def polygon_area_m2(coords: list[tuple[float, float]]) -> float:
    if len(coords) < 3:
        return 0.0
    lat0 = sum(c[0] for c in coords) / len(coords)
    lon0 = sum(c[1] for c in coords) / len(coords)
    m_per_lat = 111132.92 - 559.82 * math.cos(2 * math.radians(lat0))
    m_per_lon = 111412.84 * math.cos(math.radians(lat0))
    pts = [((lon - lon0) * m_per_lon, (lat - lat0) * m_per_lat) for lat, lon in coords]
    area = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        area += x1 * y2 - x2 * y1
    return abs(area) * 0.5


def bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def compass_dir(deg: float) -> str:
    dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    return dirs[int(((deg + 22.5) % 360) // 45)]


def main() -> None:
    t0 = time.time()
    print(f"Scanning {PBF_PATH} ({PBF_PATH.stat().st_size / 1e6:.1f} MB) in 2 fast passes...")

    # Pass 1: Collect coordinates of all nodes in either bbox + tagged POIs
    node_coords: dict[int, tuple[str, float, float]] = {}
    buckets = {
        k: {
            "meta": {mk: mv for mk, mv in v.items() if mk != "bbox"},
            "stadium_polygons": [],
            "metro_stations": [],
            "bus_stops": [],
            "parking": [],
            "gates": [],
            "roads": [],
        }
        for k, v in STADIUMS.items()
    }

    u_b = STADIUMS["uppal"]["bbox"]
    c_b = STADIUMS["chinnaswamy"]["bbox"]

    fp_nodes = osmium.FileProcessor(str(PBF_PATH)).with_filter(osmium.filter.EntityFilter(osmium.osm.NODE))
    for n in fp_nodes:
        if not n.location.valid():
            continue
        lat, lon = n.location.lat, n.location.lon
        k = None
        if u_b[0] <= lat <= u_b[2] and u_b[1] <= lon <= u_b[3]:
            k = "uppal"
        elif c_b[0] <= lat <= c_b[2] and c_b[1] <= lon <= c_b[3]:
            k = "chinnaswamy"
        if k is None:
            continue
        node_coords[n.id] = (k, lat, lon)
        if not n.tags:
            continue
        tags = n.tags
        meta = STADIUMS[k]
        d = haversine_m(meta["center_lat"], meta["center_lon"], lat, lon)
        if d > meta["radius_m"]:
            continue
        name = tags.get("name") or tags.get("name:en") or ""
        station_tag = tags.get("station", "")
        railway = tags.get("railway", "")
        pt = tags.get("public_transport", "")
        highway = tags.get("highway", "")
        amenity = tags.get("amenity", "")
        entrance = tags.get("entrance", "")
        barrier = tags.get("barrier", "")
        bearing = round(bearing_deg(meta["center_lat"], meta["center_lon"], lat, lon), 1)
        card = compass_dir(bearing)

        low = name.lower()
        if (
            station_tag == "subway"
            or railway == "subway_entrance"
            or (railway == "station" and any(t in low for t in ("metro", "stadium", "cubbon", "mg road", "mahatma", "vidhana", "uppal", "ngri")))
            or (pt == "station" and ("metro" in low or station_tag == "subway"))
        ):
            buckets[k]["metro_stations"].append({
                "osm_id": f"node/{n.id}",
                "name": name or railway,
                "type": railway or pt or station_tag,
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "distance_m": round(d, 1),
                "bearing_deg": bearing,
                "direction": card,
            })
        if (highway == "bus_stop" or (pt in ("platform", "stop_position") and tags.get("bus") == "yes")) and d <= 900:
            buckets[k]["bus_stops"].append({
                "osm_id": f"node/{n.id}",
                "name": name or "Unnamed bus stop",
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "distance_m": round(d, 1),
                "direction": card,
            })
        if amenity == "parking" and d <= 900:
            buckets[k]["parking"].append({
                "osm_id": f"node/{n.id}",
                "name": name or "Parking",
                "capacity": tags.get("capacity"),
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "distance_m": round(d, 1),
                "direction": card,
            })
        if (barrier == "gate" or entrance or "gate" in low) and d <= 380:
            buckets[k]["gates"].append({
                "osm_id": f"node/{n.id}",
                "name": name or f"Gate ({card})",
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "distance_m": round(d, 1),
                "bearing_deg": bearing,
                "direction": card,
            })

    print(f"Pass 1 done in {time.time() - t0:.1f}s — matched {len(node_coords)} nodes inside stadium bboxes.")

    # Pass 2: Inspect only ways with matching node IDs (using C++ IdSet filter? Manual ref lookup is O(1)!)
    t1 = time.time()
    nid_set = set(node_coords.keys())
    fp_ways = osmium.FileProcessor(str(PBF_PATH)).with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    for w in fp_ways:
        if not w.tags:
            continue
        tags = w.tags
        leisure = tags.get("leisure")
        building = tags.get("building")
        amenity = tags.get("amenity")
        highway = tags.get("highway")
        if not (
            leisure == "stadium"
            or building == "stadium"
            or amenity == "parking"
            or highway in ("primary", "secondary", "tertiary", "trunk", "residential", "footway", "pedestrian", "unclassified")
        ):
            continue
        refs = [nd.ref for nd in w.nodes]
        hit_refs = [r for r in refs if r in nid_set]
        if not hit_refs:
            continue
        coords = [(node_coords[r][1], node_coords[r][2]) for r in hit_refs]
        k = node_coords[hit_refs[0]][0]
        meta = STADIUMS[k]
        lat_avg = sum(c[0] for c in coords) / len(coords)
        lon_avg = sum(c[1] for c in coords) / len(coords)
        d = haversine_m(meta["center_lat"], meta["center_lon"], lat_avg, lon_avg)
        bearing = round(bearing_deg(meta["center_lat"], meta["center_lon"], lat_avg, lon_avg), 1)
        card = compass_dir(bearing)
        name = tags.get("name") or tags.get("name:en") or ""

        if (leisure == "stadium" or building == "stadium") and d <= 450 and len(coords) >= 4:
            buckets[k]["stadium_polygons"].append({
                "osm_id": f"way/{w.id}",
                "name": name or leisure or building,
                "area_m2": round(polygon_area_m2(coords), 1),
                "capacity_tag": tags.get("capacity"),
                "centroid_lat": round(lat_avg, 6),
                "centroid_lon": round(lon_avg, 6),
                "vertex_count": len(coords),
                "sample_coords": [[round(c[0], 6), round(c[1], 6)] for c in coords[:: max(1, len(coords) // 48)]],
            })
        elif amenity == "parking" and d <= 900 and len(coords) >= 4:
            buckets[k]["parking"].append({
                "osm_id": f"way/{w.id}",
                "name": name or "Parking Area",
                "area_m2": round(polygon_area_m2(coords), 1),
                "capacity": tags.get("capacity"),
                "lat": round(lat_avg, 6),
                "lon": round(lon_avg, 6),
                "distance_m": round(d, 1),
                "direction": card,
            })
        elif highway and d <= 650:
            buckets[k]["roads"].append({
                "osm_id": f"way/{w.id}",
                "name": name,
                "highway": highway,
                "lanes": tags.get("lanes"),
                "width": tags.get("width"),
                "oneway": tags.get("oneway"),
                "sidewalk": tags.get("sidewalk"),
                "distance_m": round(d, 1),
                "direction": card,
            })

    print(f"Pass 2 done in {time.time() - t1:.1f}s (total {time.time() - t0:.1f}s)")

    output = {
        "source_pbf": str(PBF_PATH),
        "source_pbf_size_bytes": PBF_PATH.stat().st_size,
        "immutable_note": "Extracted from OpenStreetMap southern-zone-latest.osm.pbf. Physical geometry is locked read-only.",
        "stadiums": {},
    }

    for k, b in buckets.items():
        metros = sorted(b["metro_stations"], key=lambda x: x["distance_m"])
        bus_stops = sorted(b["bus_stops"], key=lambda x: x["distance_m"])
        parking = sorted(b["parking"], key=lambda x: x["distance_m"])
        gates = sorted(b["gates"], key=lambda x: x["distance_m"])
        road_counts: dict[str, int] = {}
        for r in b["roads"]:
            road_counts[r["highway"]] = road_counts.get(r["highway"], 0) + 1
        named_roads = sorted({r["name"] for r in b["roads"] if r["name"]})[:25]

        print(f"\n=== {k.upper()}: {b['meta']['name']} ===")
        print(f"  Stadium polygons: {len(b['stadium_polygons'])}")
        for sp in b["stadium_polygons"][:3]:
            print(f"    {sp['osm_id']} '{sp['name']}' area={sp['area_m2']} m² cap={sp['capacity_tag']}")
        print(f"  Metro nodes: {len(metros)}")
        for m in metros[:8]:
            print(f"    {m['distance_m']:6.1f}m {m['direction']:2s}  {m['name']} ({m['type']})")
        print(f"  Bus stops (<=900m): {len(bus_stops)}")
        print(f"  Parking lots (<=900m): {len(parking)}")
        print(f"  Gates/entrances (<=380m): {len(gates)}")
        print(f"  Roads (<=650m): {len(b['roads'])} -> {road_counts}")

        output["stadiums"][k] = {
            "meta": b["meta"],
            "stadium_polygons": b["stadium_polygons"][:3],
            "metro_stations": metros[:16],
            "bus_stop_count_900m": len(bus_stops),
            "bus_stops": bus_stops[:12],
            "parking_count_900m": len(parking),
            "parking": parking[:12],
            "gate_count_380m": len(gates),
            "gates": gates[:20],
            "road_counts_650m": road_counts,
            "unique_road_names": named_roads,
            "roads_sample": sorted(
                [r for r in b["roads"] if r["name"] or r.get("width") or r.get("lanes")],
                key=lambda x: x["distance_m"],
            )[:30],
        }

    for out_path in OUT_PATHS:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(output, indent=2), encoding="utf-8")
        print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
