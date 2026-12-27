"""Query Wikidata SPARQL + Overpass API to assemble real All-India stadiums (Dataset A).
Writes raw responses to F:\\VENUEFLOW_DATA\\india\\ for complete auditability.
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path
import requests

os.environ["TEMP"] = r"E:\dev-cache\temp"
os.environ["TMP"] = r"E:\dev-cache\temp"

OUT_DIR = Path(r"F:\VENUEFLOW_DATA\india")
OUT_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "VenueFlowCrowdSafety/2.0 (research-stadium-catalog; python-requests)"}


def fetch_wikidata_stadiums() -> list[dict]:
    print("=== 1. QUERYING WIKIDATA SPARQL FOR ALL-INDIA STADIUMS ===")
    query = """
SELECT DISTINCT ?item ?itemLabel ?cityLabel ?cap ?coord ?sportLabel ?osmWay WHERE {
  VALUES ?cls { wd:Q483110 wd:Q1194951 wd:Q1154710 wd:Q2319498 wd:Q1076486 }
  ?item wdt:P31 ?cls .
  ?item wdt:P17 wd:Q668 .
  OPTIONAL { ?item wdt:P1083 ?cap . }
  OPTIONAL { ?item wdt:P625 ?coord . }
  OPTIONAL { ?item wdt:P131 ?city . }
  OPTIONAL { ?item wdt:P641 ?sport . }
  OPTIONAL { ?item wdt:P10689 ?osmWay . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
LIMIT 900
"""
    r = requests.get(
        "https://query.wikidata.org/sparql",
        params={"query": query, "format": "json"},
        headers=HEADERS,
        timeout=60,
    )
    r.raise_for_status()
    rows = r.json().get("results", {}).get("bindings", [])
    print(f"  Received {len(rows)} raw Wikidata rows.")
    raw_path = OUT_DIR / "wikidata_stadiums_raw.json"
    raw_path.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    return rows


def fetch_overpass_sample() -> list[dict]:
    """Query Overpass API for named [leisure=stadium] across India in chunks to get real OSM IDs & coords."""
    print("=== 2. QUERYING OVERPASS API FOR REAL INDIAN OSM STADIUMS ===")
    # 4 clean regional bboxes covering India without timing out Overpass
    bboxes = [
        ("north", "23.0,68.0,35.5,82.0"),
        ("east_ne", "20.5,82.0,29.5,97.5"),
        ("west_central", "15.0,68.0,23.0,82.0"),
        ("south", "8.0,73.5,19.5,85.0"),
    ]
    elements: list[dict] = []
    endpoints = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
    ]
    for region, bbox in bboxes:
        q = f'[out:json][timeout:35];(way["leisure"="stadium"]["name"]({bbox});relation["leisure"="stadium"]["name"]({bbox}););out tags center 180;'
        ok = False
        for ep in endpoints:
            try:
                r = requests.post(ep, data={"data": q}, headers=HEADERS, timeout=45)
                if r.status_code == 200:
                    data = r.json().get("elements", [])
                    print(f"  Region {region}: {len(data)} OSM stadiums via {ep}")
                    for el in data:
                        el["_region"] = region
                    elements.extend(data)
                    ok = True
                    break
                else:
                    print(f"  Region {region} HTTP {r.status_code} via {ep}")
            except Exception as e:
                print(f"  Region {region} err via {ep}: {e}")
        if not ok:
            print(f"  Region {region}: skipped (Overpass busy)")
        time.sleep(1.5)
    raw_path = OUT_DIR / "overpass_stadiums_raw.json"
    raw_path.write_text(json.dumps(elements, indent=2), encoding="utf-8")
    return elements


def main() -> None:
    wd = fetch_wikidata_stadiums()
    ov = fetch_overpass_sample()
    print(f"Done. Wikidata rows={len(wd)}, Overpass elements={len(ov)}")


if __name__ == "__main__":
    main()
