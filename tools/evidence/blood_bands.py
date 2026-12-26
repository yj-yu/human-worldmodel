"""Test point, update and full-schedule coverage with disjoint participants."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_bands import (
    BLOCKS,
    SCOPES,
    SLOTS,
    BloodBands,
    rank,
    residuals,
)
from human_worldmodel.learning.blood_curve import (
    METHODS,
    ORIGINS,
    with_baseline,
)

if __package__:
    from . import blood_curve as study
else:
    import blood_curve as study

OUTPUT = Path(__file__).with_name("blood_bands_results.json")
PLAN = "eff500d4e386de96abc085dc75c1137d7f04ac3e"
SEED = 261228
REPEATS = 24
TRAIN = 60
BASELINES = ("mean", "zero")


def orders(n, repeats=REPEATS):
    rng = np.random.default_rng(SEED)
    return tuple(rng.permutation(n) for _ in range(repeats))


def folds(order, train=TRAIN):
    if train < 2 or len(order) < train + 5 or sorted(order) != list(range(len(order))):
        raise ValueError(
            "Expected a permutation with room for training and calibration"
        )
    for i, case in enumerate(order):
        others = np.roll(order, -i)[1:]
        yield others[:train], others[train:], case


def example(rows):
    """One separate, fixed interactive split with no test rows."""
    p = orders(len(rows), 1)[0]
    return BloodBands.fit(rows[p[:TRAIN]], rows[p[TRAIN:]])


def replay(rows, permutations, train=TRAIN):
    """Return inclusion and full log widths in repeat, person, method, scope, slot order."""
    shape = (len(permutations), len(rows), len(METHODS), len(SCOPES), len(SLOTS))
    hits = np.empty(shape, dtype=bool)
    widths = np.empty(shape, dtype=float)
    for i, order in enumerate(permutations):
        if len(order) != len(rows):
            raise ValueError("Each row needs exactly one test turn")
        for fit, calibration, held in folds(order, train):
            bands = BloodBands.fit(rows[fit], rows[calibration])
            errors = residuals(bands.models, rows[held : held + 1])[0]
            hits[i, held] = errors[:, None, :] <= bands.radius
            widths[i, held] = 2 * bands.radius
    return hits, widths


def summary(inside, widths):
    """Axes of the inputs are split, participant, prediction slot."""
    if (
        inside.ndim != 3
        or inside.shape != widths.shape
        or inside.shape[2] != len(SLOTS)
    ):
        raise ValueError("Incompatible replay matrices")
    visit = np.stack([inside[..., b].all(axis=2) for b in BLOCKS], axis=2)
    all_in = visit.all(axis=2)
    first = (~visit).argmax(axis=2)
    split_rates = all_in.mean(axis=1)
    log_width = float(widths.mean(axis=0).mean())
    return {
        "people": inside.shape[1],
        "slot_coverage": inside.mean(axis=0).mean(axis=0),
        "point_coverage": float(inside.mean(axis=0).mean()),
        "visit_coverage": visit.mean(axis=0).mean(axis=0),
        "series_coverage": float(all_in.mean(axis=0).mean()),
        "series_split_range": [float(split_rates.min()), float(split_rates.max())],
        "first_miss": [
            float(((~all_in) & (first == j)).mean(axis=0).mean())
            for j in range(len(ORIGINS))
        ],
        "log_width": log_width,
        "upper_over_lower": math.exp(log_width),
    }


def contrast(hits, widths, other, scope="series"):
    """Paired full-schedule comparison of joint series versus a named rule."""
    target = (METHODS.index("joint"), SCOPES.index("series"))
    comparator = (METHODS.index(other), SCOPES.index(scope))

    def paired(v):
        return v[:, :, target[0], target[1]] - v[:, :, comparator[0], comparator[1]]

    return {
        "coverage_difference": float(
            paired(hits.all(axis=-1).astype(float)).mean(axis=0).mean()
        ),
        "log_width_difference": float(paired(widths).mean(axis=0).mean()),
    }


def analyse(rows, filtration, permutations):
    hits, widths = replay(rows, permutations)
    if np.any(np.diff(widths, axis=3) < 0):
        raise ValueError("Expected nested prediction bands")
    joint = METHODS.index("joint")
    return {
        "methods": {
            name: {
                mode: summary(hits[:, :, k, s], widths[:, :, k, s])
                for s, mode in enumerate(SCOPES)
            }
            for k, name in enumerate(METHODS)
        },
        "joint_series_minus": {
            "joint_point": contrast(hits, widths, "joint", "point"),
            "median_series": contrast(hits, widths, "median"),
            "own_series": contrast(hits, widths, "own"),
        },
        "joint_by_filtration": {
            name: {
                mode: summary(hits[:, select, joint, s], widths[:, select, joint, s])
                for s, mode in enumerate(SCOPES)
            }
            for name, select in (
                ("below60", filtration < 60),
                ("atLeast60", filtration >= 60),
            )
        },
    }


def run(folder):
    raw, filtration = study.cohort(folder)
    n = len(raw)
    orders_by_repeat = orders(n)
    return {
        "plan": PLAN,
        "doi": "10.6084/m9.figshare.24978102.v1",
        "people": n,
        "seed": SEED,
        "permutations": REPEATS,
        "train": TRAIN,
        "calibrate": n - TRAIN - 1,
        "rank": rank(n - TRAIN - 1),
        "target": 0.8,
        "slots": SLOTS,
        "forecast_origins": ORIGINS,
        "baseline": {
            b: analyse(with_baseline(raw, baseline=b), filtration, orders_by_repeat)
            for b in BASELINES
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    body = json.dumps(
        run(args.folder), allow_nan=False, indent=2, default=lambda a: a.tolist()
    )
    report = json.loads(body)
    if args.check:
        if not study.compatible(report, json.loads(OUTPUT.read_text(encoding="utf-8"))):
            raise SystemExit("Band results have changed")
    else:
        OUTPUT.write_text(body + "\n", encoding="utf-8")
    print(json.dumps(report["baseline"]["mean"]["joint_series_minus"], indent=2))


if __name__ == "__main__":
    main()
