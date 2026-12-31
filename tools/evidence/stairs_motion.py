"""Subject and riser holdout on Reznick et al. Stair/s3. See STAIRS_PLAN.md."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PLAN = "068bc2de2cd199af987db3a9a74a6a1a90b23142"
DIGEST = "c83cad34fca5748dd565c212a335658c2e7ea0a5be1b162c6b7d70b010c03dae"
RESULT = HERE / "stairs_motion.json"
SEED = 20261231
REPS = 10000
MODES = ("w2s", "s1", "s2", "s3", "s2w")
LABELS = (20, 25, 30, 35)
RISER = np.array([97, 120, 146, 162])
DEPTH = np.array([315, 305, 295, 285])
JOINTS = ("Hip", "Knee", "Ankle")
POINTS = 150
DIRECTIONS = ("up", "down")


def source(path):
    """Authenticate the HDF5 container before loading any array."""
    import h5py

    path = Path(path).resolve(strict=True)
    if path.is_relative_to(ROOT):
        raise ValueError("Keep the archive outside the checkout")
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != DIGEST:
            raise ValueError("Unexpected motion dataset")
    return h5py.File(path, "r")


def conditions(f):
    people = list(f["Normalized"].values())
    if len(people) != 10:
        raise ValueError("Expected ten participants")
    for person, stage in enumerate(people):
        for direction, letter in enumerate(("i", "in")):
            for level, angle in enumerate(LABELS):
                for segment, mode in enumerate(MODES):
                    yield (
                        (person, direction, level, segment),
                        stage["Stair"][mode][letter + str(angle)],
                    )


def steps(group):
    angles = np.stack(
        [group[f"jointAngles/{j}Angles"][:, 0, :] for j in JOINTS], axis=1
    )
    meta = group["events/StrideDetails"][:].T
    if angles.shape != (len(meta), 3, POINTS) or meta.shape[1:] != (4,):
        raise ValueError("Stride layout")
    if not (
        np.isfinite(meta).all()
        and np.array_equal(meta[:, 1] - meta[:, 0], meta[:, 2])
        and np.all(meta[:, 2] > 0)
        and set(meta[:, 3]) <= {1, 2}
    ):
        raise ValueError("Stride metadata")
    valid = np.isfinite(angles).all(axis=(1, 2))
    if not valid.any():
        raise ValueError("Missing sagittal angles")
    return valid, angles[valid], meta[valid]


def load(path):
    shape = (10, 2, 4, 5)
    count = np.zeros(shape, dtype=int)
    angles = np.full((*shape, 3, POINTS), np.nan)
    durations = np.full(shape, np.nan)
    with source(path) as f:
        for key, g in conditions(f):
            mask, curves, meta = steps(g)
            count[key] = mask.sum()
            angles[key] = np.median(curves, axis=0)
            durations[key] = np.median(meta[:, 2]) / 100
    if np.any(count == 0) or not np.isfinite(angles).all():
        raise ValueError("Missing condition")
    return angles, count, durations


def reversed_at(x, offset):
    """An offset of one moves each value one sample later after reversal."""
    x = np.asarray(x)
    idx = (np.arange(x.shape[-1]) - np.asarray(offset, dtype=int)[..., None]) % x.shape[
        -1
    ]
    return np.take_along_axis(x[..., ::-1], np.broadcast_to(idx, x.shape), axis=-1)


def offsets(up, down, shared=True):
    if up.shape != down.shape or up.ndim != 3:
        raise ValueError("Expected heights x joints x time")
    losses = np.stack(
        [
            np.abs(np.roll(up[..., ::-1], k, axis=-1) - down).mean(axis=2)
            for k in range(up.shape[-1])
        ]
    )
    return np.argmin(losses.mean(axis=1) if shared else losses, axis=0)


def predict(train):
    """Only training participants and endpoint heights reach this function."""
    if (
        train.shape[1:] != (2, 2, 3, POINTS)
        or len(train) < 2
        or not np.isfinite(train).all()
    ):
        raise ValueError("Expected complete training endpoints")
    upper, lower = np.median(train, axis=0)
    shift = offsets(upper, lower)
    f = ((RISER[1:3] - RISER[0]) / (RISER[-1] - RISER[0]))[:, None, None]

    def blend(templates):
        return (1 - f) * templates[0] + f * templates[1]

    up = blend(upper)
    return {
        "separate": blend(lower),
        "aligned": reversed_at(up, shift),
        "reversed": up[..., ::-1],
        "ascent": up,
        "nearest": np.where(f < 0.5, lower[0], lower[1]),
    }, shift


def fold(curves, idx):
    if curves.shape[1:] != (2, 4, 3, POINTS) or idx not in range(len(curves)):
        raise ValueError("Expected participant x direction x height x joint x phase")
    train = np.take(np.delete(curves, idx, axis=0), [0, 3], axis=2)
    preds, shift = predict(train)
    target = curves[idx, 1, 1:3]
    # Diagnostic only. The true target selects its own best alignment.
    oracle = offsets(preds["ascent"], target, shared=False)
    preds["oracle"] = reversed_at(preds["ascent"], oracle)
    return target, preds, shift


def compare(errors, resample):
    means = errors.mean(axis=1)
    diff = means[:, 0] - means[:, 1]
    ci = np.quantile(diff[resample].mean(axis=1), [0.025, 0.975])
    return {
        "delta": float(diff.mean()),
        "improved": int((diff < 0).sum()),
        "tied": int((diff == 0).sum()),
        "interval": ci.tolist(),
    }


def evaluate(curves):
    if not np.isfinite(curves).all():
        raise ValueError("All samples required")
    errors = []
    shifts = []
    for i in range(len(curves)):
        target, preds, shift = fold(curves, i)
        keys = list(preds)
        errors.append(
            np.abs(target[:, :, None, :] - np.stack(list(preds.values()), axis=2)).mean(
                axis=-1
            )
        )
        shifts.append(shift)
    e = np.stack(errors)
    resample = np.random.Generator(np.random.PCG64(SEED)).integers(
        len(e), size=(REPS, len(e))
    )
    result = {}
    for j, label in enumerate(JOINTS):
        joint = e[:, :, j]
        summary = {}
        for k, method in enumerate(keys):
            mae = joint[:, :, k].mean(axis=0)
            summary[method] = {"mae": float(mae.mean()), "byRiser": mae.tolist()}
        turns = np.array(shifts)[:, j]
        result[label] = {
            "mae": summary,
            "offsetRange": [int(turns.min()), int(turns.max())],
            "separateMinusAligned": compare(joint, resample),
        }
    return result


def report(angles, counts):
    k = MODES.index("s3")
    return {
        "source": "10.6084/m9.figshare.14558184.v1",
        "sha256": DIGEST,
        "plan": PLAN,
        "seed": SEED,
        "resamples": REPS,
        "people": len(angles),
        "riserMillimetres": RISER.tolist(),
        "directions": list(DIRECTIONS),
        "stages": list(MODES),
        "strides": counts.sum(axis=0).tolist(),
        "n": int(counts.sum()),
        "analysisStrides": int(counts[:, :, :, k].sum()),
        "testStrides": int(counts[:, 1, 1:3, k].sum()),
        "joints": evaluate(angles[:, :, :, k]),
    }


def neat(tree, digits=6):
    if isinstance(tree, dict):
        return {k: neat(v, digits) for k, v in tree.items()}
    if isinstance(tree, (tuple, list)):
        return [neat(v, digits) for v in tree]
    return round(float(tree), digits) if isinstance(tree, float) else tree


def encode(tree):
    return json.dumps(neat(tree), sort_keys=True, indent=2, allow_nan=False) + "\n"


def confirm(path, data, write):
    if write:
        path.write_text(data, encoding="utf-8")
    elif data != path.read_text(encoding="utf-8"):
        raise SystemExit("Stale " + path.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = parser.parse_args()
    x, c, _ = load(args.source)
    result = report(x, c)
    confirm(RESULT, encode(result), args.write)
    print(
        "s3 strides",
        result["analysisStrides"],
        "across",
        result["people"],
        "participants",
    )
    print("Knee", encode(result["joints"]["Knee"]))


if __name__ == "__main__":
    main()
