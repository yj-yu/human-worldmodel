"""Cross-participant, unseen-incline check and display trajectories.

CC0 normalized data described by Reznick et al. See INCLINE_PLAN.md.
Only aggregate angle profiles are distributed.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_incline_data.js"
RESULT = HERE / "incline_results.json"
DIGEST = "c83cad34fca5748dd565c212a335658c2e7ea0a5be1b162c6b7d70b010c03dae"
SPEEDS = {"s0x8": 0.8, "s1": 1.0, "s1x2": 1.2}
ANGLES = [0, 5, 10]
JOINTS = ["Hip", "Knee", "Ankle", "Pelvis", "FootProgress"]
SEED = 20261229
REPS = 10_000


def condition(group):
    stride = group["events/StrideDetails"][:].T
    if not (
        np.array_equal(stride[:, 1] - stride[:, 0], stride[:, 2])
        and np.all(stride[:, 2] > 0)
        and set(stride[:, 3]) == {1, 2}
    ):
        raise ValueError("Check side and timing fields")
    curves = np.stack([group[f"jointAngles/{key}Angles"][:, 0, :] for key in JOINTS], axis=1)
    n = stride.shape[0]
    if curves.shape != (n, len(JOINTS), 150) or not np.isfinite(curves).all():
        raise ValueError("Incomplete sagittal angles")
    forces = group["forceplates/Force"][:]
    if forces.shape != (n, 3, 150) or not np.isfinite(forces).all():
        raise ValueError("Incomplete force data")
    # A separate estimate used exclusively for the display support window.
    # First unloading after midstance on the median force magnitude trace.
    typical = np.median(np.linalg.norm(forces, axis=1), axis=0)
    low = np.flatnonzero(typical[60:121] < 20)
    stance = 100 * (60 + low[0]) / 149 if len(low) else np.nan
    return np.median(curves, axis=0), [n, 12000 / np.median(stride[:, 2]), stance]


def load(path):
    import h5py

    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != DIGEST:
            raise ValueError("Expected Figshare Normalized.mat v1")
    with h5py.File(path, "r") as f:
        participants = list(f["Normalized"].values())
        if len(participants) != 10:
            raise ValueError("Expected ten participants")
        values = [
            condition(person["Walk"][speed]["i" + str(angle)])
            for person in participants
            for speed in SPEEDS
            for angle in ANGLES
        ]
    curves, metadata = zip(*values, strict=True)
    shape = (len(participants), len(SPEEDS), len(ANGLES))
    return (np.asarray(curves).reshape(*shape, len(JOINTS), 150), np.asarray(metadata).reshape(*shape, 3))


def forecasts(curves):
    """Only 0° and 10° enter the templates and the personal baseline."""
    edges = curves[:, :, [0, 2], :3, :]
    train = np.stack([np.median(np.delete(edges, i, axis=0), axis=0) for i in range(len(edges))])
    level, high = train[:, :, 0], train[:, :, 1]
    personal = edges[:, :, 0]
    return {
        "level": level,
        "midpoint": (level + high) * 0.5,
        "personal": personal,
        "adjusted": personal + (high - level) * 0.5,
    }


def score(curves):
    models = forecasts(curves)
    y = curves[:, :, 1, :3, :]
    errors = {k: np.mean(np.abs(v - y), axis=-1) for k, v in models.items()}
    n = len(curves)
    idx = np.random.Generator(np.random.PCG64(SEED)).integers(0, n, size=(REPS, n))

    def compare(candidate, base):
        delta = errors[candidate] - errors[base]
        means = delta.mean(axis=1)
        interval = np.quantile(means[idx].mean(axis=1), [0.025, 0.975], axis=0, method="linear")
        return {
            k: {
                "reference": float(errors[base][:, :, j].mean()),
                "prediction": float(errors[candidate][:, :, j].mean()),
                "difference": float(means[:, j].mean()),
                "interval": interval[:, j].tolist(),
                "improved": int((means[:, j] < 0).sum()),
                "by_speed": delta[:, :, j].mean(axis=0).tolist(),
            }
            for j, k in enumerate(JOINTS[:3])
        }

    return {"independent": compare("midpoint", "level"), "personal": compare("adjusted", "personal")}


def display(curves, meta):
    groups = []
    for s, speed in enumerate(SPEEDS.values()):
        for a, deg in enumerate(ANGLES):
            angles = np.median(curves[:, s, a], axis=0)
            count, cadence, stance = meta[:, s, a].T
            valid = stance[np.isfinite(stance)]
            if len(valid) < 6 or not (np.all(cadence > 0) and 50 < np.median(valid) < 76):
                raise ValueError("Insufficient support information")
            # The normalized record includes both heel strikes. Join its
            # boundaries over 4% of each end for cyclic playback only.
            t = np.linspace(0, 1, angles.shape[-1])
            q = np.arange(100) / 100
            delta = (angles[:, -1] - angles[:, 0]) / 2
            fade = np.clip((np.abs(t - 0.5) - 0.46) / 0.04, 0, 1)
            seam = fade**2 * (3 - 2 * fade) * np.sign(0.5 - t)
            cyclic = angles + delta[:, None] * seam[None, :]
            sampled = [np.interp(q, t, v).round(3).tolist() for v in cyclic]
            groups.append(
                dict(
                    speed=round(3.6 * speed, 3),
                    degrees=deg,
                    strides=int(count.sum()),
                    cadence=round(float(np.median(cadence)), 4),
                    support=round(float(np.median(valid)), 4),
                    forcePeople=len(valid),
                    series=sampled,
                )
            )
    return {"people": len(curves), "joints": JOINTS, "groups": groups}


def outputs(curves, meta):
    if int(meta[..., 0].sum()) != 4291:
        raise ValueError("Unexpected number of strides")
    data = display(curves, meta)
    result = {
        "plan": "38959203046f40a8e712370fef47e69cb7288e58",
        "source": "https://doi.org/10.6084/m9.figshare.14558184.v1",
        "sha256": DIGEST,
        "people": len(curves),
        "nominal_mps": list(SPEEDS.values()),
        "degrees": ANGLES,
        "strides": meta[..., 0].sum(axis=0).astype(int).tolist(),
        "missing_display_stance": int(np.isnan(meta[..., 2]).sum()),
        "replicates": REPS,
        "seed": SEED,
        "units": "degrees MAE",
        "held_out": 5,
        "tests": score(curves),
    }

    def tidy(x):
        if isinstance(x, float):
            return round(x, 8)
        if isinstance(x, list):
            return [tidy(y) for y in x]
        if isinstance(x, dict):
            return {k: tidy(v) for k, v in x.items()}
        return x

    text = json.dumps(tidy(result), allow_nan=False, indent=2) + "\n"
    js = "// Reznick et al. CC0. Aggregate display curves only. See tools/evidence/INCLINE.md.\n"
    js += (
        "(globalThis.HWMStudio ||= {}).InclineData = "
        + json.dumps(data, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )
    return {RESULT: text, ASSET: js}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for path, text in outputs(*load(args.input)).items():
        if args.check:
            if path.read_text(encoding="utf-8") != text:
                raise SystemExit(f"Regenerate {path.name}")
            print("Verified", path.name)
        else:
            path.write_text(text, encoding="utf-8")
            print("Generated", path.name)


if __name__ == "__main__":
    main()
