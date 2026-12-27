"""Download verified real pedestrian-dynamics datasets strictly to F:\\VENUEFLOW_DATA\\
and record exact URLs, HTTP statuses, byte sizes, and SHA-256 hashes in download_manifest.json.
Skips any multi-GB video archives.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
import zipfile
from pathlib import Path

import requests

# Enforce cache/temp on E:
os.environ["TEMP"] = r"E:\dev-cache\temp"
os.environ["TMP"] = r"E:\dev-cache\temp"
os.environ["PIP_CACHE_DIR"] = r"E:\dev-cache\pip"

BASE = Path(r"F:\VENUEFLOW_DATA")
JULICH_DIR = BASE / "datasets" / "julich"
MADRAS_DIR = BASE / "datasets" / "madras"
GTFS_BMRCL_DIR = BASE / "gtfs" / "bmrcl"
MANIFEST_PATH = BASE / "download_manifest.json"
WORKSPACE_MANIFEST = Path(r"F:\FIXPROJECT\venueflow-main\ml\download_manifest.json")
WORKSPACE_BMRCL_DIR = Path(r"F:\FIXPROJECT\venueflow-main\data\gtfs\bmrcl")

for d in (JULICH_DIR, MADRAS_DIR, GTFS_BMRCL_DIR, WORKSPACE_BMRCL_DIR):
    d.mkdir(parents=True, exist_ok=True)

SESSION = requests.Session()
SESSION.headers["User-Agent"] = "VenueFlowResearch/1.0 (+crowd-safety-modeling)"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dest: Path, max_mb: float = 400.0) -> dict:
    rec = {"url": url, "dest": str(dest), "status": None, "bytes": 0, "sha256": None, "skipped": False, "error": None}
    if dest.exists() and dest.stat().st_size > 1000:
        rec["status"] = "cached"
        rec["bytes"] = dest.stat().st_size
        rec["sha256"] = sha256_file(dest)
        return rec
    try:
        with SESSION.get(url, stream=True, timeout=60, allow_redirects=True) as r:
            rec["status"] = r.status_code
            rec["final_url"] = r.url
            if r.status_code != 200:
                rec["error"] = f"HTTP {r.status_code}"
                return rec
            cl = r.headers.get("Content-Length")
            if cl and int(cl) > max_mb * 1024 * 1024:
                rec["skipped"] = True
                rec["error"] = f"Skipped: size {int(cl)/1e6:.1f} MB > {max_mb} MB"
                return rec
            tmp = dest.with_suffix(dest.suffix + ".part")
            total = 0
            with tmp.open("wb") as f:
                for chunk in r.iter_content(chunk_size=1 << 18):
                    if chunk:
                        total += len(chunk)
                        if total > max_mb * 1024 * 1024:
                            rec["skipped"] = True
                            rec["error"] = f"Aborted: exceeded {max_mb} MB"
                            tmp.unlink(missing_ok=True)
                            return rec
                        f.write(chunk)
            tmp.replace(dest)
            rec["bytes"] = total
            rec["sha256"] = sha256_file(dest)
            print(f"  OK {dest.name}: {total/1e6:.2f} MB  sha256={rec['sha256'][:12]}...")
    except Exception as e:
        rec["error"] = str(e)
        print(f"  ERR {url}: {e}")
    return rec


def discover_julich_txt_links(page_id: str) -> list[str]:
    url = f"https://ped.fz-juelich.de/da/doku.php?id={page_id}"
    try:
        r = SESSION.get(url, timeout=30)
        if r.status_code != 200:
            print(f"  Page {page_id}: HTTP {r.status_code}")
            return []
        # Match trajectory txt/zip and metadata json links, excluding videos/hdf5/xls
        links = sorted(set(re.findall(r'href=["\'](https?://ped\.fz-juelich\.de/experiments/[^"\']+)["\']', r.text, re.I)))
        keep = [
            l for l in links
            if any(tok in l.lower() for tok in ("_txt.zip", "trajectories_txt", "trajecories_txt", "metadata.json", "trajectories.zip"))
            and "video" not in l.lower()
            and "hdf5" not in l.lower()
            and "_h5" not in l.lower()
        ]
        # Prefer https
        return [l.replace("http://ped.fz-juelich.de/", "https://ped.fz-juelich.de/") for l in keep]
    except Exception as e:
        print(f"  Page {page_id} err: {e}")
        return []


def extract_zip(zpath: Path, target_dir: Path) -> list[str]:
    extracted = []
    if not zpath.exists() or not zipfile.is_zipfile(zpath):
        return extracted
    target_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zpath, "r") as zf:
        for member in zf.namelist():
            if member.endswith("/"):
                continue
            zf.extract(member, target_dir)
            extracted.append(member)
    return extracted


def main() -> None:
    manifest: dict = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "disk_root": str(BASE),
        "datasets": {"julich": [], "madras": [], "bmrcl_gtfs": []},
        "julich_pages_probed": {},
    }

    # 1. Discover & download Jülich regimes: Hermes bottleneck, crossing90, bidirectional, corridor density sweeps, 2021 bottleneck
    julich_pages = [
        "hermes_bottleneck",
        "bottleneck",
        "bottleneck1",
        "crossing_90",
        "crossing_120",
        "corridor1",
        "corridor2",
        "corridor3",
        "corridor4",
    ]
    print("=== 1. JÜLICH ARCHIVE DISCOVERY & DOWNLOAD ===")
    seen_urls: set[str] = set()
    for pid in julich_pages:
        print(f"Probing page: {pid}")
        links = discover_julich_txt_links(pid)
        manifest["julich_pages_probed"][pid] = links
        for link in links:
            if link in seen_urls:
                continue
            seen_urls.add(link)
            fname = link.rsplit("/", 1)[-1]
            # Keep download total modest per zip (<= 150 MB)
            dest = JULICH_DIR / f"{pid}__{fname}"
            print(f"  Downloading {fname} ({pid})...")
            rec = download_file(link, dest, max_mb=150.0)
            rec["regime_page"] = pid
            if dest.exists() and dest.suffix.lower() == ".zip" and not rec["skipped"] and not rec["error"]:
                ex_dir = JULICH_DIR / "extracted" / f"{pid}__{dest.stem}"
                ex_files = extract_zip(dest, ex_dir)
                rec["extracted_count"] = len(ex_files)
                rec["extracted_dir"] = str(ex_dir)
                rec["sample_files"] = ex_files[:10]
            manifest["datasets"]["julich"].append(rec)

    # 2. Download Zenodo MADRAS dataset (33.64 MB)
    print("\n=== 2. ZENODO MADRAS DOWNLOAD ===")
    madras_url = "https://zenodo.org/api/records/13830435/files/Data_Madras.zip/content"
    madras_dest = MADRAS_DIR / "Data_Madras.zip"
    mrec = download_file(madras_url, madras_dest, max_mb=200.0)
    mrec["doi"] = "10.5281/zenodo.13830435"
    if madras_dest.exists() and not mrec["error"]:
        ex_dir = MADRAS_DIR / "extracted"
        ex_files = extract_zip(madras_dest, ex_dir)
        mrec["extracted_count"] = len(ex_files)
        mrec["extracted_dir"] = str(ex_dir)
        mrec["sample_files"] = ex_files[:25]
    manifest["datasets"]["madras"].append(mrec)

    # 3. Download BMRCL Namma Metro GTFS (mdb-3634)
    print("\n=== 3. BMRCL NAMMA METRO GTFS (mdb-3634) DOWNLOAD ===")
    bmrcl_url = "https://raw.githubusercontent.com/Vonter/bmrcl-gtfs/main/gtfs/bmrcl.zip"
    bmrcl_dest = GTFS_BMRCL_DIR / "bmrcl.zip"
    brec = download_file(bmrcl_url, bmrcl_dest, max_mb=50.0)
    brec["feed_id"] = "mdb-3634"
    if bmrcl_dest.exists() and not brec["error"]:
        ex_dir = GTFS_BMRCL_DIR / "extracted"
        ex_files = extract_zip(bmrcl_dest, ex_dir)
        brec["extracted_count"] = len(ex_files)
        brec["extracted_dir"] = str(ex_dir)
        brec["sample_files"] = ex_files[:20]
        # Copy zip to workspace slot as well for loader reproducibility
        import shutil
        shutil.copy2(bmrcl_dest, WORKSPACE_BMRCL_DIR / "bmrcl.zip")
    manifest["datasets"]["bmrcl_gtfs"].append(brec)

    for p in (MANIFEST_PATH, WORKSPACE_MANIFEST):
        p.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"Wrote manifest: {p}")


if __name__ == "__main__":
    main()
