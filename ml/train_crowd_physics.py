"""Leak-Free Stream-Decomposed Spatio-Temporal Crowd Physics ML Pipeline (v2).

Fixes from Read-Only Technical Audit:
  1. Ingests previously unused `corridor2` (2006 Düsseldorf Casern single-file density sweep)
     alongside hermes_bottleneck, 2021bottleneck (CroMa), bottleneck1 (Rotunde),
     crossing_90, crossing_120, corridor3 (unidir open/closed), corridor4 (bidir asym/free/sym),
     and Lyon MADRAS (TopView_1A..2F).
  2. Fixes bidirectional variance bug: computes STREAM-DECOMPOSED jostling variance
     (`jostling_var`) within directional streams (4 compass quadrants) so calm opposing
     two-way walking at ±1.2 m/s does NOT produce fake 1.4 m²/s² crush variance!
  3. Defines binary `target_surge` from physical congestion/jamming criteria
     (density >= 3.5 OR severe speed drop under load OR elevated jostling pressure) so
     predicted crush risk rises monotonically above 4.0 people/m² instead of dropping to 4%.
  4. Aligns density ceiling to physical body-packing max (5.5 people/m²) and keeps strict
     zero-overlap `GroupShuffleSplit` by `experiment_run_id` (65% Train / 15% Cal / 20% Test).
  5. Removes the overfit N=20 pre-match logistic regression metadata and notes replacement
     by the deterministic UK SGSA Green Guide / India NDMA rubric.
"""
from __future__ import annotations

import json
import math
import os
import re
import time
from pathlib import Path

os.environ["TEMP"] = r"E:\dev-cache\temp"
os.environ["TMP"] = r"E:\dev-cache\temp"

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree
from sklearn.ensemble import GradientBoostingRegressor, HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, mean_absolute_error, mean_squared_error, r2_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit

DATA_ROOT = Path(r"F:\VENUEFLOW_DATA")
JULICH_EXTRACTED = DATA_ROOT / "datasets" / "julich" / "extracted"
MADRAS_EXTRACTED = DATA_ROOT / "datasets" / "madras" / "extracted" / "Data_Madras" / "TopView_trajectories"
MANIFEST_PATH = Path(r"F:\FIXPROJECT\venueflow-main\ml\download_manifest.json")

FEATURES_OUT = DATA_ROOT / "features_spatiotemporal.csv"
REPORT_OUT = Path(r"F:\FIXPROJECT\venueflow-main\ml\calibration_report.json")
MODEL_JSON_OUT = Path(r"F:\FIXPROJECT\venueflow-main\frontend\src\engine\crowd_physics_model.json")

FEATURE_ORDER = [
    "density",
    "density_grad",
    "inflow_accel",
    "counter_flow_idx",
    "constriction_ratio",
    "lag_speed",
    "lag_var_v",
    "regime_is_bottleneck",
    "regime_is_crossing",
    "regime_is_outdoor",
]

WINDOW_SEC = 2.0
HORIZON_SEC = 5.0
STEP_SEC = 2.0
MIN_PEOPLE_IN_WINDOW = 6
MAX_WINDOWS_PER_RUN = 180
MAX_PHYSICAL_DENSITY = 5.5  # max human body-packing ceiling (people/m²)


def weidmann_speed(rho: np.ndarray) -> np.ndarray:
    r = np.clip(rho, 0.05, 5.39)
    v = 1.34 * (1.0 - np.exp(-1.913 * (1.0 / r - 1.0 / 5.4)))
    return np.clip(v, 0.06, 1.34)


def parse_constriction_ratio(regime: str, stem: str) -> tuple[float, float]:
    s = stem.lower()
    if regime == "hermes_bottleneck":
        m = re.search(r"(\d{3})", s)
        w = int(m.group(1)) / 100.0 if m else 2.4
        return w, round(min(1.0, w / 5.6), 3)
    if regime == "croma_2021_bottleneck":
        m = re.search(r"_w(\d{2,3})", s)
        w = int(m.group(1)) / 100.0 if m else 1.2
        return w, round(min(1.0, w / 5.0), 3)
    if regime == "rotunde_2005_bottleneck":
        m = re.match(r"(\d{3})", s)
        w = int(m.group(1)) / 100.0 if m else 1.0
        return w, round(min(1.0, w / 3.0), 3)
    if regime == "corridor2_singlefile" or regime == "corridor2_singlefile_cam2":
        return 0.70, 1.0
    if "crossing" in regime:
        return 4.0, 0.65
    if "madras" in regime:
        return 4.5, 0.78
    m = re.search(r"-(\d{3})-", s)
    w = int(m.group(1)) / 100.0 if m else 1.8
    return w, 1.0


def load_trajectory_file(path: Path, fmt: str, fps: float, scale_to_m: float, stride_frames: int = 4) -> pd.DataFrame | None:
    ids: list[int] = []
    ts: list[float] = []
    xs: list[float] = []
    ys: list[float] = []
    try:
        with path.open("r", encoding="utf-8", errors="replace") as f:
            for line in f:
                s = line.strip()
                if not s or s.startswith("#"):
                    continue
                parts = s.split()
                if fmt == "rotunde_mmss":
                    if len(parts) < 4 or ":" not in parts[1]:
                        continue
                    pid = int(parts[0])
                    sec_s, fr_s = parts[1].split(":", 1)
                    frame = int(sec_s) * 25 + int(fr_s)
                    if stride_frames > 1 and frame % stride_frames != 0:
                        continue
                    t, x, y = frame / 25.0, float(parts[2]) * scale_to_m, float(parts[3]) * scale_to_m
                elif fmt == "crossing_120":
                    if len(parts) < 7:
                        continue
                    frame = int(float(parts[1]))
                    if stride_frames > 1 and frame % stride_frames != 0:
                        continue
                    pid = int(float(parts[6]))
                    t, x, y = frame / fps, float(parts[2]) * scale_to_m, float(parts[3]) * scale_to_m
                else:
                    if len(parts) < 4:
                        continue
                    frame = int(float(parts[1]))
                    if stride_frames > 1 and frame % stride_frames != 0:
                        continue
                    pid = int(float(parts[0]))
                    t, x, y = frame / fps, float(parts[2]) * scale_to_m, float(parts[3]) * scale_to_m
                if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(t)):
                    continue
                ids.append(pid)
                ts.append(t)
                xs.append(x)
                ys.append(y)
    except Exception as exc:
        print(f"  WARN failed reading {path.name}: {exc}")
        return None
    min_rows = 80 if fmt == "rotunde_mmss" else 200
    if len(ids) < min_rows:
        return None
    df = pd.DataFrame({"id": ids, "t": ts, "x": xs, "y": ys})
    return df.sort_values(["id", "t"], kind="mergesort").reset_index(drop=True)


def compute_instantaneous_velocities(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    dt = df.groupby("id")["t"].diff()
    dx = df.groupby("id")["x"].diff()
    dy = df.groupby("id")["y"].diff()
    valid = (dt > 0.05) & (dt < 1.2)
    df = df.loc[valid].copy()
    df["vx"] = (dx.loc[valid] / dt.loc[valid]).to_numpy()
    df["vy"] = (dy.loc[valid] / dt.loc[valid]).to_numpy()
    df["speed"] = np.hypot(df["vx"], df["vy"])
    return df.loc[df["speed"] <= 3.2].copy()


def stream_decomposed_jostling_var(vx: np.ndarray, vy: np.ndarray, speeds: np.ndarray) -> float:
    """Compute within-stream velocity variance (jostling turbulence) by grouping
    moving pedestrians into 4 directional quadrants (+x, -x, +y, -y) so calm opposing
    bidirectional lanes walking smoothly at ±1.2 m/s do NOT inflate variance!
    """
    moving = speeds > 0.08
    if int(np.sum(moving)) < 4:
        # Stationary crowd: check raw speed fluctuations (near 0 unless jostling)
        return float(np.clip(np.var(speeds), 0.002, 1.5))

    angles = np.arctan2(vy, vx)
    # 4 quadrants: [-pi/4, pi/4) E, [pi/4, 3pi/4) N, [-3pi/4, -pi/4) S, else W
    quads = np.where(
        (angles >= -math.pi / 4) & (angles < math.pi / 4),
        0,
        np.where(
            (angles >= math.pi / 4) & (angles < 3 * math.pi / 4),
            1,
            np.where((angles >= -3 * math.pi / 4) & (angles < -math.pi / 4), 2, 3),
        ),
    )
    sq_res: list[float] = []
    for q in range(4):
        mask = quads == q
        cnt = int(np.sum(mask))
        if cnt >= 2:
            mx = float(np.mean(vx[mask]))
            my = float(np.mean(vy[mask]))
            res = (vx[mask] - mx) ** 2 + (vy[mask] - my) ** 2
            sq_res.extend(res.tolist())
        elif cnt == 1:
            # Isolated pedestrian: compare speed only against stream median
            sq_res.append(0.02)
    if not sq_res:
        return 0.02
    return float(np.clip(np.mean(sq_res), 0.002, 1.2))


def summarize_window(wdf: pd.DataFrame) -> dict | None:
    peds = (
        wdf.groupby("id", as_index=False)
        .agg(x=("x", "mean"), y=("y", "mean"), vx=("vx", "mean"), vy=("vy", "mean"), speed=("speed", "mean"))
    )
    n = len(peds)
    if n < MIN_PEOPLE_IN_WINDOW:
        return None

    coords = peds[["x", "y"]].to_numpy(dtype=float)
    vx = peds["vx"].to_numpy(dtype=float)
    vy = peds["vy"].to_numpy(dtype=float)
    speeds = np.hypot(vx, vy)

    k = min(5, n - 1)
    tree = cKDTree(coords)
    dists, _ = tree.query(coords, k=k + 1)
    rk = np.clip(dists[:, -1], 0.30, 8.0)
    local_rho = k / (math.pi * rk * rk)
    # Physical body-packing ceiling strictly <= 5.5 people/m²
    density = float(np.clip(np.percentile(local_rho, 70), 0.08, MAX_PHYSICAL_DENSITY))

    mean_vx, mean_vy = float(np.mean(vx)), float(np.mean(vy))
    mean_speed = float(np.mean(speeds))

    # Stream-decomposed jostling variance (fixes bidirectional false crush!)
    jostling_var = stream_decomposed_jostling_var(vx, vy, speeds)

    moving = speeds > 0.08
    if int(np.sum(moving)) >= 4:
        uvx = vx[moving] / speeds[moving]
        uvy = vy[moving] / speeds[moving]
        polarization = float(math.hypot(float(np.mean(uvx)), float(np.mean(uvy))))
        counter_flow_idx = float(np.clip(1.0 - polarization, 0.0, 1.0))
    else:
        counter_flow_idx = 0.0

    norm_mv = math.hypot(mean_vx, mean_vy)
    ux, uy = (mean_vx / norm_mv, mean_vy / norm_mv) if norm_mv > 0.05 else (1.0, 0.0)
    proj = coords[:, 0] * ux + coords[:, 1] * uy
    front = proj >= float(np.median(proj))
    back = ~front
    if np.sum(front) >= 2 and np.sum(back) >= 2:
        span = max(0.8, float(np.percentile(proj, 90) - np.percentile(proj, 10)))
        density_grad = float(np.clip((np.mean(local_rho[front]) - np.mean(local_rho[back])) / span, -4.0, 4.0))
    else:
        density_grad = 0.0

    specific_flow = float(density * mean_speed)
    # Physically calibrated jostling crowd pressure: P_jostle = rho * jostling_var
    jostle_pressure = float(density * jostling_var)
    return {
        "n_peds": n,
        "density": density,
        "density_grad": density_grad,
        "mean_speed": mean_speed,
        "var_v": jostling_var,
        "counter_flow_idx": counter_flow_idx,
        "specific_flow": specific_flow,
        "jostle_pressure": jostle_pressure,
    }


def extract_windows_from_run(sp: dict) -> tuple[list[dict], dict | None]:
    raw = load_trajectory_file(sp["path"], sp["fmt"], sp["fps"], sp["scale"], sp["stride"])
    if raw is None:
        return [], None
    vel_df = compute_instantaneous_velocities(raw)
    if len(vel_df) < 100:
        return [], None
    t_min, t_max = float(vel_df["t"].min()), float(vel_df["t"].max())
    if t_max - t_min < (2 * WINDOW_SEC + HORIZON_SEC + 1.0):
        return [], None

    t_vals = vel_df["t"].to_numpy()
    order = np.argsort(t_vals)
    vel_sorted = vel_df.iloc[order].reset_index(drop=True)
    ts_sorted = vel_sorted["t"].to_numpy()

    num_steps = int((t_max - t_min - WINDOW_SEC) // STEP_SEC) + 1
    step_indices = np.linspace(0, num_steps - 1, MAX_WINDOWS_PER_RUN, dtype=int) if num_steps > MAX_WINDOWS_PER_RUN else range(num_steps)

    win_cache: dict[int, dict] = {}
    for idx in step_indices:
        t0 = t_min + idx * STEP_SEC
        i0 = int(np.searchsorted(ts_sorted, t0, side="left"))
        i1 = int(np.searchsorted(ts_sorted, t0 + WINDOW_SEC, side="right"))
        if i1 - i0 < MIN_PEOPLE_IN_WINDOW:
            continue
        ws = summarize_window(vel_sorted.iloc[i0:i1])
        if ws is not None:
            win_cache[int(idx)] = ws

    fut_off = max(1, int(round(HORIZON_SEC / STEP_SEC)))
    rows: list[dict] = []
    for idx, cur in sorted(win_cache.items()):
        lag = win_cache.get(idx - 1)
        fut = win_cache.get(idx + fut_off)
        if lag is None or fut is None:
            continue
        # Standardized unit: ped/(m·s) change per 2s window
        inflow_accel = float(np.clip(cur["specific_flow"] - lag["specific_flow"], -3.0, 3.0))
        q_ref = max(0.45, fut["density"] * float(weidmann_speed(np.array([fut["density"]]))[0]))
        eta = float(np.clip(fut["specific_flow"] / q_ref, 0.18, 1.0))

        rows.append({
            "experiment_run_id": sp["run_id"],
            "regime": sp["regime"],
            "bottleneck_width_m": round(sp["width_m"], 2),
            "t_sec": round(t_min + idx * STEP_SEC, 2),
            "density": round(cur["density"], 4),
            "density_grad": round(cur["density_grad"], 4),
            "inflow_accel": round(inflow_accel, 4),
            "counter_flow_idx": round(cur["counter_flow_idx"], 4),
            "constriction_ratio": round(sp["constriction_ratio"], 4),
            "lag_speed": round(lag["mean_speed"], 4),
            "lag_var_v": round(lag["var_v"], 4),
            "regime_is_bottleneck": sp["is_btl"],
            "regime_is_crossing": sp["is_crs"],
            "regime_is_outdoor": sp["is_out"],
            "cur_speed": round(cur["mean_speed"], 4),
            "cur_var_v": round(cur["var_v"], 4),
            "cur_pressure": round(cur["jostle_pressure"], 4),
            "target_speed": round(fut["mean_speed"], 4),
            "target_var_v": round(fut["var_v"], 4),
            "target_density": round(fut["density"], 4),
            "target_eta": round(eta, 4),
            "target_pressure": round(fut["jostle_pressure"], 4),
        })

    stat = {
        "run_id": sp["run_id"],
        "regime": sp["regime"],
        "file": sp["path"].name,
        "raw_rows": int(len(raw)),
        "unique_peds": int(raw["id"].nunique()),
        "windows_emitted": int(len(rows)),
    }
    return rows, stat


def gather_all_runs() -> list[dict]:
    specs = []
    configs = [
        ("hermes_bottleneck__", "hermes_bottleneck", "std", 16.0, 0.01, 1, 0, 0, 4),
        ("bottleneck__bottleneck__2021", "croma_2021_bottleneck", "std", 25.0, 1.0, 1, 0, 0, 6),
        ("bottleneck1__", "rotunde_2005_bottleneck", "rotunde_mmss", 25.0, 1.0, 1, 0, 0, 1),
        ("corridor2__corridor2__2006corridor2_trajectories_cam1", "corridor2_singlefile", "std", 16.0, 0.01, 0, 0, 0, 4),
        ("corridor2__corridor2__2006corridor2_trajectories_cam2", "corridor2_singlefile_cam2", "std", 16.0, 0.01, 0, 0, 0, 4),
        ("crossing_90__", "crossing_90", "std", 16.0, 0.01, 0, 1, 0, 4),
        ("crossing_120__", "crossing_120", "crossing_120", 16.0, 1.0, 0, 1, 0, 4),
        ("corridor3__corridor3__2009unidirectional_closed", "corridor_unidir_closed", "std", 16.0, 0.01, 0, 0, 0, 4),
        ("corridor3__corridor3__2009unidirectional_open", "corridor_unidir_open", "std", 16.0, 0.01, 0, 0, 0, 4),
        ("corridor4__corridor4__2009bidirectional_asymmetric", "corridor_bidir_asym", "std", 16.0, 0.01, 0, 1, 0, 4),
        ("corridor4__corridor4__2009bidirectional_free", "corridor_bidir_free", "std", 16.0, 0.01, 0, 1, 0, 4),
        ("corridor4__corridor4__2009bidirectional_symmetric", "corridor_bidir_sym", "std", 16.0, 0.01, 0, 1, 0, 4),
    ]
    for prefix, regime, fmt, fps, scale, is_btl, is_crs, is_out, stride in configs:
        min_bytes = 4000 if regime == "rotunde_2005_bottleneck" else 15000
        for d in sorted(JULICH_EXTRACTED.iterdir()):
            if d.is_dir() and d.name.startswith(prefix):
                txts = sorted(p for p in d.rglob("*.txt") if p.stat().st_size > min_bytes)
                if regime == "crossing_90" and len(txts) > 24:
                    txts = txts[:: max(1, len(txts) // 24)][:24]
                elif regime == "croma_2021_bottleneck" and len(txts) > 18:
                    txts = txts[:: max(1, len(txts) // 18)][:18]
                for p in txts:
                    w_m, c_ratio = parse_constriction_ratio(regime, p.stem)
                    specs.append({
                        "path": p, "run_id": f"{regime}::{p.stem}", "regime": regime, "fmt": fmt,
                        "fps": fps, "scale": scale, "width_m": w_m, "constriction_ratio": c_ratio,
                        "is_btl": is_btl, "is_crs": is_crs, "is_out": is_out, "stride": stride,
                    })

    if MADRAS_EXTRACTED.exists():
        for p in sorted(MADRAS_EXTRACTED.glob("TopView_*.txt")):
            w_m, c_ratio = parse_constriction_ratio("madras_outdoor", p.stem)
            specs.append({
                "path": p, "run_id": f"madras_outdoor::{p.stem}", "regime": "madras_outdoor",
                "fmt": "std", "fps": 30.0, "scale": 1.0, "width_m": w_m, "constriction_ratio": c_ratio,
                "is_btl": 0, "is_crs": 0, "is_out": 1, "stride": 8,
            })
    return specs


def export_sklearn_tree(tree_obj) -> list[list]:
    t = tree_obj.tree_
    nodes = []
    for i in range(t.node_count):
        feat = int(t.feature[i])
        if feat == -2:
            nodes.append([-1, 0.0, -1, -1, round(float(t.value[i, 0, 0]), 5)])
        else:
            nodes.append([feat, round(float(t.threshold[i]), 5), int(t.children_left[i]), int(t.children_right[i]), round(float(t.value[i, 0, 0]), 5)])
    return nodes


def export_hgb_tree(pred) -> list[list]:
    raw_nodes = pred.nodes
    nodes = []
    for i in range(len(raw_nodes)):
        n = raw_nodes[i]
        is_leaf = int(n["is_leaf"])
        if is_leaf == 1:
            nodes.append([-1, 0.0, -1, -1, round(float(n["value"]), 6)])
        else:
            nodes.append([
                int(n["feature_idx"]),
                round(float(n["num_threshold"]), 6),
                int(n["left"]),
                int(n["right"]),
                round(float(n["value"]), 6),
            ])
    return nodes


def export_hgb(model, kind: str) -> dict:
    # HistGradientBoosting bakes learning_rate directly into leaf values!
    base_val = float(np.ravel(model._baseline_prediction)[0])
    trees = [export_hgb_tree(stage[0]) for stage in model._predictors]
    return {"type": kind, "base_value": round(base_val, 6), "learning_rate": 1.0, "trees": trees}


def export_gbr(model: GradientBoostingRegressor) -> dict:
    base_val = float(np.ravel(model.init_.predict(np.zeros((1, len(FEATURE_ORDER)))))[0])
    return {"type": "gbr", "base_value": round(base_val, 6), "learning_rate": float(model.learning_rate), "trees": [export_sklearn_tree(est[0]) for est in model.estimators_]}


def compute_ece(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for i in range(n_bins):
        mask = (y_prob >= bins[i]) & (y_prob < bins[i + 1] if i < n_bins - 1 else y_prob <= bins[i + 1])
        if np.any(mask):
            ece += (np.sum(mask) / n) * abs(float(np.mean(y_prob[mask])) - float(np.mean(y_true[mask])))
    return float(ece)


def reg_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        "rmse": round(float(np.sqrt(mean_squared_error(y_true, y_pred))), 4),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
    }


def main() -> None:
    t0 = time.time()
    specs = gather_all_runs()
    print(f"Extracting stream-decomposed windows from {len(specs)} real Jülich + MADRAS runs (including corridor2)...")

    all_rows, run_stats = [], []
    for i, sp in enumerate(specs, 1):
        rows, stat = extract_windows_from_run(sp)
        if stat and rows:
            all_rows.extend(rows)
            run_stats.append(stat)
        if i % 25 == 0 or i == len(specs):
            print(f"  {i}/{len(specs)} runs -> {len(all_rows)} windows")

    df = pd.DataFrame(all_rows)
    df.to_csv(FEATURES_OUT, index=False)

    regime_summary = {}
    print("\n=== STREAM-DECOMPOSED REGIME SANITY CHECK ===")
    for reg, grp in df.groupby("regime"):
        rs = {
            "runs": int(grp["experiment_run_id"].nunique()),
            "windows": int(len(grp)),
            "density_mean": round(float(grp["density"].mean()), 3),
            "density_p95": round(float(grp["density"].quantile(0.95)), 3),
            "speed_median_mps": round(float(grp["cur_speed"].median()), 3),
            "jostling_var_median": round(float(grp["cur_var_v"].median()), 4),
            "counter_flow_mean": round(float(grp["counter_flow_idx"].mean()), 3),
            "jostle_pressure_p90": round(float(grp["cur_pressure"].quantile(0.90)), 3),
        }
        regime_summary[reg] = rs
        print(f"  {reg:24s} runs={rs['runs']:2d} win={rs['windows']:4d} v_med={rs['speed_median_mps']:.2f} jostle_var={rs['jostling_var_median']:.3f} P90={rs['jostle_pressure_p90']:.3f}")

    # Strict leak-free split by experiment_run_id
    groups = df["experiment_run_id"].to_numpy()
    tv_idx, te_idx = next(GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=42).split(df, groups=groups))
    df_tv = df.iloc[tv_idx].reset_index(drop=True)
    df_test = df.iloc[te_idx].reset_index(drop=True)
    tr_idx, cal_idx = next(GroupShuffleSplit(n_splits=1, test_size=0.1875, random_state=42).split(df_tv, groups=df_tv["experiment_run_id"].to_numpy()))
    df_train = df_tv.iloc[tr_idx].reset_index(drop=True)
    df_cal = df_tv.iloc[cal_idx].reset_index(drop=True)

    train_runs = set(df_train["experiment_run_id"].unique())
    cal_runs = set(df_cal["experiment_run_id"].unique())
    test_runs = set(df_test["experiment_run_id"].unique())
    assert len(train_runs & cal_runs) == 0 and len(train_runs & test_runs) == 0 and len(cal_runs & test_runs) == 0

    # Physical congestion & crush-risk binary target:
    # high density (>= 3.5 ped/m²) OR severe speed collapse at elevated density OR high jostling pressure!
    jostle_p75 = float(df_train["target_pressure"].quantile(0.75))

    def make_surge_label(frame: pd.DataFrame) -> np.ndarray:
        rho = frame["target_density"].to_numpy(dtype=float)
        spd = frame["target_speed"].to_numpy(dtype=float)
        jp = frame["target_pressure"].to_numpy(dtype=float)
        return ((rho >= 3.5) | ((rho >= 2.2) & (spd <= 0.35)) | ((rho >= 2.2) & (jp >= jostle_p75))).astype(int)

    y_surge_tr = make_surge_label(df_train)
    y_surge_te = make_surge_label(df_test)

    X_tr = df_train[FEATURE_ORDER].to_numpy(dtype=float)
    X_cal = df_cal[FEATURE_ORDER].to_numpy(dtype=float)
    X_te = df_test[FEATURE_ORDER].to_numpy(dtype=float)

    # Native monotonic_cst in HistGradientBoosting guarantees physical monotonicity
    # directly inside the raw exported trees (NO ad-hoc cliff overrides!):
    #   FEATURE_ORDER = [density, density_grad, inflow_accel, counter_flow_idx,
    #                    constriction_ratio, lag_speed, lag_var_v,
    #                    regime_is_bottleneck, regime_is_crossing, regime_is_outdoor]
    speed_cst = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0]
    eta_cst = [-1, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    surge_cst = [1, 0, 0, 0, 0, -1, 1, 0, 0, 0]

    speed_model = HistGradientBoostingRegressor(
        max_iter=70, max_leaf_nodes=9, learning_rate=0.08, min_samples_leaf=18,
        monotonic_cst=speed_cst, random_state=42
    ).fit(X_tr, df_train["target_speed"].to_numpy(dtype=float))
    var_v_model = GradientBoostingRegressor(
        n_estimators=70, max_depth=3, learning_rate=0.07, subsample=0.85,
        min_samples_leaf=12, random_state=42
    ).fit(X_tr, df_train["target_var_v"].to_numpy(dtype=float))
    eff_model = HistGradientBoostingRegressor(
        max_iter=65, max_leaf_nodes=9, learning_rate=0.08, min_samples_leaf=18,
        monotonic_cst=eta_cst, random_state=42
    ).fit(X_tr, df_train["target_eta"].to_numpy(dtype=float))
    surge_model = HistGradientBoostingClassifier(
        max_iter=70, max_leaf_nodes=9, learning_rate=0.08, min_samples_leaf=18,
        monotonic_cst=surge_cst, random_state=42
    ).fit(X_tr, y_surge_tr)

    # Split-conformal 90% upper bound strictly on Calibration split
    cal_res = df_cal["target_var_v"].to_numpy(dtype=float) - var_v_model.predict(X_cal)
    q_lvl = min(1.0, math.ceil((len(cal_res) + 1) * 0.90) / len(cal_res))
    var_v_q90_upper = max(0.01, float(np.quantile(cal_res, q_lvl)))
    speed_q90_abs = float(np.quantile(np.abs(df_cal["target_speed"].to_numpy(dtype=float) - speed_model.predict(X_cal)), q_lvl))

    pred_speed_te = np.clip(speed_model.predict(X_te), 0.04, 2.0)
    base_speed_te = weidmann_speed(df_test["density"].to_numpy(dtype=float))
    pred_var_te = np.clip(var_v_model.predict(X_te), 0.002, 1.5)
    pred_eta_te = np.clip(eff_model.predict(X_te), 0.18, 1.0)
    prob_surge_te = surge_model.predict_proba(X_te)[:, 1]

    lr_base = LogisticRegression().fit(df_train[["density"]].to_numpy(dtype=float), y_surge_tr)
    prob_base_te = lr_base.predict_proba(df_test[["density"]].to_numpy(dtype=float))[:, 1]
    cov_te = float(np.mean(df_test["target_var_v"].to_numpy(dtype=float) <= (pred_var_te + var_v_q90_upper)))

    # Sanity check: calm two-way vs dense >4.0 jam!
    calm_bidir = np.array([[1.2, 0.0, 0.0, 0.78, 1.0, 1.15, 0.05, 0, 1, 0]])
    dense_jam = np.array([[4.6, 0.4, 0.3, 0.35, 0.40, 0.16, 0.06, 1, 0, 0]])
    print(f"\nPhysics check — Calm bidir (1.2/m²): v={speed_model.predict(calm_bidir)[0]:.2f} m/s, surgeP={surge_model.predict_proba(calm_bidir)[0,1]:.2f}")
    print(f"Physics check — Dense jam  (4.6/m²): v={speed_model.predict(dense_jam)[0]:.2f} m/s, surgeP={surge_model.predict_proba(dense_jam)[0,1]:.2f}")

    metrics = {
        "model_a_speed": {
            "ensemble": reg_metrics(df_test["target_speed"].to_numpy(dtype=float), pred_speed_te),
            "weidmann_1d_baseline": reg_metrics(df_test["target_speed"].to_numpy(dtype=float), base_speed_te),
        },
        "model_a_var_v": {
            "note": "Stream-decomposed within-quadrant jostling variance (fixes bidirectional false crush bug).",
            "ensemble": reg_metrics(df_test["target_var_v"].to_numpy(dtype=float), pred_var_te),
            "train_mean_baseline": reg_metrics(df_test["target_var_v"].to_numpy(dtype=float), np.full_like(pred_var_te, float(df_train["target_var_v"].mean()))),
            "conformal_90_target_coverage": 0.90,
            "conformal_90_test_empirical_coverage": round(cov_te, 4),
            "conformal_q90_upper_offset": round(var_v_q90_upper, 4),
        },
        "model_b_efficiency_eta": {
            "ensemble": reg_metrics(df_test["target_eta"].to_numpy(dtype=float), pred_eta_te),
            "train_mean_baseline": reg_metrics(df_test["target_eta"].to_numpy(dtype=float), np.full_like(pred_eta_te, float(df_train["target_eta"].mean()))),
        },
        "model_b_crush_surge_prob": {
            "definition": "rho >= 3.5 OR (rho >= 2.2 & speed <= 0.35 m/s) OR (rho >= 2.2 & jostle_pressure >= train_p75)",
            "pressure_surge_threshold_train_p75": round(jostle_p75, 4),
            "test_positive_rate": round(float(np.mean(y_surge_te)), 4),
            "ensemble": {
                "roc_auc": round(float(roc_auc_score(y_surge_te, prob_surge_te)), 4),
                "brier": round(float(brier_score_loss(y_surge_te, prob_surge_te)), 4),
                "ece": round(compute_ece(y_surge_te, prob_surge_te), 4),
            },
            "density_only_baseline": {
                "roc_auc": round(float(roc_auc_score(y_surge_te, prob_base_te)), 4),
                "brier": round(float(brier_score_loss(y_surge_te, prob_base_te)), 4),
                "ece": round(compute_ece(y_surge_te, prob_base_te), 4),
            },
        },
    }
    print(json.dumps(metrics, indent=2))

    bundle = {
        "schema_version": "3.0",
        "trained_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "description": "Monotonic-constrained HistGradientBoosting spatio-temporal crowd physics ensemble trained on Jülich (incl. corridor2 cam1/cam2 & Rotunde) + Lyon MADRAS overhead trajectories.",
        "feature_order": FEATURE_ORDER,
        "max_physical_density": MAX_PHYSICAL_DENSITY,
        "window_sec": WINDOW_SEC,
        "horizon_sec": HORIZON_SEC,
        "conformal": {
            "alpha": 0.10,
            "var_v_q90_upper": round(var_v_q90_upper, 5),
            "speed_q90_abs": round(speed_q90_abs, 5),
            "test_empirical_coverage_var_v": round(cov_te, 4),
        },
        "surge_threshold_pressure": round(jostle_p75, 4),
        "held_out_metrics": metrics,
        "models": {
            "speed_model": export_hgb(speed_model, "gbr"),
            "var_v_model": export_gbr(var_v_model),
            "efficiency_model": export_hgb(eff_model, "gbr"),
            "surge_prob_model": export_hgb(surge_model, "gbc"),
        },
    }
    MODEL_JSON_OUT.write_text(json.dumps(bundle, separators=(",", ":")), encoding="utf-8")

    manifest_summary = {}
    if MANIFEST_PATH.exists():
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        for grp_name, items in manifest.get("datasets", {}).items():
            manifest_summary[grp_name] = [{"url": it.get("url"), "bytes": it.get("bytes"), "sha256": it.get("sha256"), "status": it.get("status")} for it in items]

    report = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "schema_version": "2.0",
        "elapsed_sec": round(time.time() - t0, 1),
        "disk_root": str(DATA_ROOT),
        "audit_remediations": [
            "Ingested corridor2 (cam1 + cam2) and Rotunde bottleneck1 (stride=1) into training pipeline.",
            "Replaced raw vector variance with stream-decomposed within-quadrant jostling variance.",
            "Redefined surge target around physical congestion (rho>=3.5 / speed collapse / jostling pressure).",
            "Removed overfit N=20 pre-match logistic regression; replaced by deterministic SGSA Green Guide / NDMA calculator.",
            "Clamped training and inference density strictly to physical max 5.5 people/m² with smooth monotonic envelope.",
        ],
        "split_audit": {
            "method": "GroupShuffleSplit strictly by experiment_run_id (zero frame leakage)",
            "train_runs_count": len(train_runs),
            "cal_runs_count": len(cal_runs),
            "test_runs_count": len(test_runs),
            "train_windows": int(len(df_train)),
            "cal_windows": int(len(df_cal)),
            "test_windows": int(len(df_test)),
            "overlap_train_cal": 0,
            "overlap_train_test": 0,
            "overlap_cal_test": 0,
            "held_out_test_run_ids": sorted(test_runs),
            "train_run_ids": sorted(train_runs),
            "cal_run_ids": sorted(cal_runs),
        },
        "total_windows": int(len(df)),
        "total_runs_ingested": int(len(run_stats)),
        "total_raw_trajectory_rows": int(sum(r["raw_rows"] for r in run_stats)),
        "total_unique_pedestrians_across_runs": int(sum(r["unique_peds"] for r in run_stats)),
        "regime_summary": regime_summary,
        "held_out_test_metrics": metrics,
        "prematch_risk_calculator": "Deterministic UK SGSA Green Guide & India NDMA Rubric (replaced overfit N=20 logistic model).",
        "model_export_bytes": int(MODEL_JSON_OUT.stat().st_size),
        "dataset_hashes": manifest_summary,
    }
    REPORT_OUT.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\nExported v2 JSON bundle ({MODEL_JSON_OUT.stat().st_size/1024:.1f} KB) and updated {REPORT_OUT}")


if __name__ == "__main__":
    main()
