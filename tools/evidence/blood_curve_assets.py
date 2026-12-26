"""Package aggregate OGTT fits and held-out errors for the offline trajectory view."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_curve import (
    MARKERS,
    ORIGINS,
    PENALTY,
    RAW_TIMES,
    UNITS,
    BloodCurve,
    with_baseline,
)

if __package__:
    from . import blood_curve as study
else:
    import blood_curve as study

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
DEST = ASSETS / "hwm_blood_curve_data.js"
PREAMBLE = """/* Rebuild with tools/evidence/blood_curve_assets.py. */
(globalThis.HWMStudio ||= {}).BloodCurveData = """


def summary(rows, held, origin):
    fit = BloodCurve.fit(rows, origin)
    if fit.n != held["n"] or held["times"] != list(RAW_TIMES[2 + fit.observations :]):
        raise ValueError("Inconsistent population or forecast horizon")
    return {
        "median": fit.median,
        "fits": {k: asdict(v) for k, v in fit.fits.items()},
        "mae": {k: v["level_mae"] for k, v in held["methods"].items()},
        "residuals": {k: v["residual_deciles"] for k, v in held["methods"].items()},
    }


def build(folder: Path):
    raw, _ = study.cohort(folder)
    report = json.loads(study.OUTPUT.read_text(encoding="utf-8"))
    if (
        report["plan"] != study.PLAN
        or report["penalty"] != PENALTY
        or report["markers"] != list(MARKERS)
        or report["units"] != list(UNITS)
        or report["draws"] != list(RAW_TIMES)
        or report["cohort"]["included"] != len(raw)
    ):
        raise ValueError("Unexpected curve report")
    out = {}
    for baseline in ("mean", "zero"):
        rows = with_baseline(raw, baseline=baseline)
        entries = report["held_out"][baseline]
        out[baseline] = {str(t): summary(rows, entries[str(t)], t) for t in ORIGINS}
    return {
        "credit": "A. Ahmadi, SUGAR v1, 10.6084/m9.figshare.24978102.v1 (CC BY 4.0). Derived coefficients, percentiles and held-out errors.",
        "plan": study.PLAN,
        "n": len(raw),
        "markers": MARKERS,
        "units": UNITS,
        "times": RAW_TIMES,
        "penalty": PENALTY,
        "cuts": np.quantile(raw, [0.05, 0.95], axis=0),
        "models": out,
    }


def render(folder: Path) -> str:
    payload = json.dumps(
        build(folder),
        separators=(",", ":"),
        allow_nan=False,
        default=lambda v: v.tolist(),
    )
    return PREAMBLE + payload + ";\n"


def verify(content: str):
    def data(script):
        if not script.startswith(PREAMBLE) or not script.endswith(";\n"):
            raise ValueError("Malformed trajectory module")
        return json.loads(script[len(PREAMBLE) : -2])

    if not study.compatible(data(content), data(DEST.read_text(encoding="utf-8"))):
        raise ValueError("Outdated curve data")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    module = render(options.folder)
    if options.check:
        verify(module)
    else:
        DEST.write_text(module, encoding="utf-8")
