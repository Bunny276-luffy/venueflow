"""Leak-free ML, FK integrity, stream-decomposed physics, and offline architecture tests."""
from __future__ import annotations

import json
import math
import re
import sqlite3
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[2]
REPORT_PATH = ROOT / "ml" / "calibration_report.json"
MODEL_PATH = ROOT / "frontend" / "src" / "engine" / "crowd_physics_model.json"
FEATURES_PATH = Path(r"F:\VENUEFLOW_DATA\features_spatiotemporal.csv")
TRANSIT_PATH = ROOT / "frontend" / "src" / "engine" / "transit_profiles.json"


def _eval_tree(nodes: list[list], feats: list[float]) -> float:
    idx = 0
    for _ in range(128):
        node = nodes[idx]
        if node[0] == -1:
            return float(node[4])
        idx = int(node[2]) if feats[int(node[0])] <= float(node[1]) else int(node[3])
    return 0.0


def _eval_model(spec: dict, feats: list[float]) -> float:
    s = float(spec["base_value"])
    lr = float(spec["learning_rate"])
    for tree in spec["trees"]:
        s += lr * _eval_tree(tree, feats)
    if spec["type"] == "gbc":
        s = max(-20.0, min(20.0, s))
        return 1.0 / (1.0 + math.exp(-s))
    return s


@pytest.fixture(scope="module")
def report() -> dict:
    assert REPORT_PATH.exists()
    return json.loads(REPORT_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def model_bundle() -> dict:
    assert MODEL_PATH.exists()
    return json.loads(MODEL_PATH.read_text(encoding="utf-8"))


def test_zero_experiment_run_id_leakage(report: dict) -> None:
    sa = report["split_audit"]
    tr, cal, te = set(sa["train_run_ids"]), set(sa["cal_run_ids"]), set(sa["held_out_test_run_ids"])
    assert len(tr) >= 20 and len(cal) >= 5 and len(te) >= 5
    assert tr.isdisjoint(cal) and tr.isdisjoint(te) and cal.isdisjoint(te)
    assert sa["overlap_train_cal"] == 0 and sa["overlap_train_test"] == 0 and sa["overlap_cal_test"] == 0


def test_corridor2_ingested_and_overfit_model_removed(report: dict) -> None:
    assert "corridor2_singlefile" in report["regime_summary"]
    assert report["total_runs_ingested"] >= 150
    assert not (ROOT / "frontend" / "src" / "engine" / "prematch_risk_model.json").exists()
    assert not (ROOT / "ml" / "train_prematch_risk.py").exists()


def test_stream_decomposed_bidir_and_monotonic_crush_risk(model_bundle: dict) -> None:
    models = model_bundle["models"]
    calm_bidir = [1.2, 0.0, 0.0, 0.78, 1.0, 1.15, 0.05, 0, 1, 0]
    dense_jam = [4.6, 0.4, 0.3, 0.35, 0.40, 0.16, 0.06, 1, 0, 0]

    v_calm = _eval_model(models["speed_model"], calm_bidir)
    v_jam = _eval_model(models["speed_model"], dense_jam)
    p_calm = _eval_model(models["surge_prob_model"], calm_bidir)
    p_jam = _eval_model(models["surge_prob_model"], dense_jam)

    assert v_calm > 0.75 and v_jam < 0.45
    assert p_calm < 0.25, f"Calm two-way flow falsely flagged high risk: {p_calm:.3f}"
    assert p_jam > 0.80, f"Dense 4.6/m² jam under-flagged risk: {p_jam:.3f}"


def test_density_bounded_to_physical_max() -> None:
    if not FEATURES_PATH.exists():
        pytest.skip("External feature cache absent")
    df = pd.read_csv(FEATURES_PATH)
    assert float(df["density"].max()) <= 5.5 + 1e-6


def test_offline_zero_cdn_in_frontend_index() -> None:
    html = (ROOT / "frontend" / "index.html").read_text(encoding="utf-8")
    assert "fonts.googleapis.com" not in html
    assert "fonts.gstatic.com" not in html
    # Strip standard inline SVG XML namespace before checking for external network URLs
    cleaned = html.replace("http://www.w3.org/2000/svg", "")
    assert not re.search(r"https?://", cleaned), "Unexpected external URL in frontend/index.html"


def test_india_relational_datasets_fk_integrity_and_scale() -> None:
    cat = json.loads((ROOT / "frontend" / "src" / "data" / "india_stadiums_catalog.json").read_text(encoding="utf-8"))
    ev = json.loads((ROOT / "frontend" / "src" / "data" / "india_stadium_events.json").read_text(encoding="utf-8"))
    stadiums = cat["stadiums"]
    assert len(stadiums) >= 150
    s_ids = {s["stadium_id"] for s in stadiums}
    for s in stadiums:
        assert s.get("data_confidence"), f"Missing data_confidence on {s['stadium_id']}"
    for e in ev["events"]:
        assert e["stadium_id"] in s_ids
        assert str(e.get("source_url", "")).startswith("https://"), f"Missing source_url on {e['event_id']}"
    db_path = Path(r"F:\VENUEFLOW_DATA\india\venueflow_india.sqlite")
    if db_path.exists():
        conn = sqlite3.connect(str(db_path))
        assert conn.execute("PRAGMA foreign_key_check;").fetchall() == []
        conn.close()


def test_python_js_raw_tree_parity_and_monotonicity(model_bundle: dict) -> None:
    import subprocess
    models = model_bundle["models"]
    vecs = [
        [round(0.2 + i * 0.25, 2), 0.0, 0.0, 0.25, 0.7, 0.8, 0.05, 1, 1, 0]
        for i in range(22)
    ]
    js_script = (
        "const fs=require('fs');"
        f"const b=JSON.parse(fs.readFileSync({json.dumps(str(MODEL_PATH))},'utf8'));"
        "function et(n,f){let i=0;for(let k=0;k<128;k++){if(n[i][0]===-1)return n[i][4];i=f[n[i][0]]<=n[i][1]?n[i][2]:n[i][3];}return 0;}"
        "function ee(s,f){let x=s.base_value;for(const t of s.trees)x+=s.learning_rate*et(t,f);return s.type==='gbc'?1/(1+Math.exp(-Math.max(-20,Math.min(20,x)))):x;}"
        f"const vs={json.dumps(vecs)};"
        "console.log(JSON.stringify(vs.map(f=>({s:ee(b.models.speed_model,f),v:ee(b.models.var_v_model,f),e:ee(b.models.efficiency_model,f),p:ee(b.models.surge_prob_model,f)}))));"
    )
    out = subprocess.check_output(["node", "-e", js_script], text=True)
    js_preds = json.loads(out)
    prev_s = prev_e = prev_p = None
    for f, jp in zip(vecs, js_preds):
        ps = _eval_model(models["speed_model"], f)
        pv = _eval_model(models["var_v_model"], f)
        pe = _eval_model(models["efficiency_model"], f)
        pp = _eval_model(models["surge_prob_model"], f)
        assert abs(ps - jp["s"]) < 1e-6
        assert abs(pv - jp["v"]) < 1e-6
        assert abs(pe - jp["e"]) < 1e-6
        assert abs(pp - jp["p"]) < 1e-6
        if prev_s is not None:
            assert ps <= prev_s + 1e-6
            assert pe <= prev_e + 1e-6
            assert pp >= prev_p - 1e-6
        prev_s, prev_e, prev_p = ps, pe, pp


def test_transit_gtfs_profiles_loaded() -> None:
    tp = json.loads(TRANSIT_PATH.read_text(encoding="utf-8"))
    assert "Cubbon Park" in tp["bmrcl_mdb_3634"]["station_summaries"]
    assert tp["hmrl_uppal"]["published_ridership_crore_per_month"] == [1.24, 1.46]
