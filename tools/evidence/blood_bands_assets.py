"""Bundle a fixed training/calibration split and distinct evaluation aggregates."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_bands import SCOPES, SLOTS, block, rank
from human_worldmodel.learning.blood_curve import (
    MARKERS,
    METHODS,
    RAW_TIMES,
    UNITS,
    with_baseline,
)

if __package__:
    from . import blood_bands as study
    from .blood_curve import cohort, compatible
    from .blood_curve_assets import ASSETS
else:
    import blood_bands as study
    from blood_curve import cohort, compatible
    from blood_curve_assets import ASSETS

DEST = ASSETS / "hwm_blood_bands_data.js"
PREAMBLE = """/* Aggregate estimates only. Rebuild with tools/evidence/blood_bands_assets.py. */
(globalThis.HWMStudio ||= {}).BloodBandsData = """


def build(folder):
    raw, _ = cohort(folder)
    report = json.loads(study.OUTPUT.read_text(encoding="utf-8"))
    n = len(raw)
    split = study.orders(n, 1)[0]
    cal = n - study.TRAIN
    if (
        report["plan"] != study.PLAN
        or report["people"] != n
        or report["train"] != study.TRAIN
        or report["calibrate"] + 1 != cal
        or report["seed"] != study.SEED
        or report["permutations"] != study.REPEATS
        or report["slots"] != [list(s) for s in SLOTS]
        or report["target"] != 0.8
    ):
        raise ValueError("Evaluation and deployment schedules differ")
    models, results = {}, {}
    for base in study.BASELINES:
        bands = study.example(with_baseline(raw, baseline=base))
        models[base] = {}
        if bands.n_calibration != cal:
            raise ValueError("Unexpected calibration size")
        for model in bands.models:
            at = model.origin
            models[base][at] = {
                "fits": {k: asdict(fit) for k, fit in model.fits.items()},
                "median": model.median,
                "radius": {
                    name: {
                        scope: bands.radius[k, s, block(at)].reshape(-1, 3)
                        for s, scope in enumerate(SCOPES)
                    }
                    for k, name in enumerate(METHODS)
                },
            }
        results[base] = report["baseline"][base]["methods"]
    return {
        "credit": "A. Ahmadi, SUGAR v1, 10.6084/m9.figshare.24978102.v1 (CC BY 4.0). Derived coefficients, split quantiles and aggregate replay.",
        "times": RAW_TIMES,
        "markers": MARKERS,
        "units": UNITS,
        "train": study.TRAIN,
        "cal": cal,
        "rank": rank(cal),
        "n": n,
        "evaluationCal": report["calibrate"],
        "permutations": study.REPEATS,
        "target": report["target"],
        "cuts": np.quantile(raw[split[: study.TRAIN]], [0.05, 0.95], axis=0),
        "models": models,
        "results": results,
    }


def render(folder):
    content = json.dumps(
        build(folder),
        separators=(",", ":"),
        allow_nan=False,
        default=lambda x: x.tolist(),
    )
    return PREAMBLE + content + ";\n"


def parse(source):
    if not source.startswith(PREAMBLE) or not source.endswith(";\n"):
        raise ValueError("Malformed band data")
    return json.loads(source[len(PREAMBLE) : -2])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = render(args.folder)
    if args.check:
        if not compatible(parse(content), parse(DEST.read_text(encoding="utf-8"))):
            raise SystemExit("Outdated band data")
    else:
        DEST.write_text(content, encoding="utf-8")
