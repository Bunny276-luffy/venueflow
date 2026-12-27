# HMRL (Hyderabad Metro Rail) GTFS Loader Slot

Drop an official HMRL GTFS archive (`hmrl.zip` containing `stops.txt`, `routes.txt`, `trips.txt`, `stop_times.txt`, `calendar.txt`) into this directory and re-run:

```bash
python ml/parse_transit_gtfs.py
```

Until an open HMRL GTFS feed is published, VenueFlow's Uppal profile uses transparently bounded L&T Metro Rail (Hyderabad) published ridership and headway ranges:
- **Published Ridership Band:** `1.24 – 1.46 crore` passengers/month (~4.1–4.9 lakh/day system-wide)
- **Peak Train Headway Bounds:** `3.5 – 6.0 min` (special IPL matchday extensions: `3.0 – 5.0 min` burst)
- **Stadium Metro Exit:** Uppal / Stadium Metro Station (~356–500 m NE of Gates A & B along NH-163)
- **OSM Geometry:** Extracted read-only from `southern-zone-latest.osm.pbf`
