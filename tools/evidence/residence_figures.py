"""Compute the chart values for the residence paper from a fresh day.

Only the 5 x 5 minute heat-map display merges neighboring bins. All masses,
tails, marginals, labels and classifications refer to the one-minute grid.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import meal_dwell as study
from . import meal_mixing as mixing
from .meal_dwell_reconstruction import coarsen

PATH = Path(__file__).with_name("residence_figures.json")


def build(cases):
    (reference,) = (r for r in cases if study.example(r) and r["grams"] == 75)
    row, tables = study.score(reference, {}, optimize=False)
    fraction = row["mg"]
    lo, model, hi = [p / fraction for p in tables]
    if len(model) != 140 or not np.isclose(model.sum(), 1):
        raise ValueError("Unexpected grid")
    a, b = model.sum(axis=1), model.sum(axis=0)
    for table in (lo, model, hi):
        if np.abs(table.sum(axis=1) - a).sum() > 1e-10 or np.abs(table.sum(axis=0) - b).sum() > 1e-10:
            raise ValueError("Mismatched marginals")
    q, _, radius = mixing.envelope(a, b)
    curves = {}
    for name, table in zip(("low", "model", "high", "entropy"), (lo, model, hi, q), strict=True):
        tails = mixing.tails(study.distribution(table))
        curves[name] = np.round(tails[:81], 10).tolist()

    def grid(matrix):
        return [round(float(x), 10) for x in coarsen(matrix, 5)[np.triu_indices(28)]]

    return {
        "example": {"grams": 75, "wait": 120, "bin_minutes": 1, "n": 140},
        "entry": np.round(a, 10).tolist(),
        "renal": np.round(b, 10).tolist(),
        "panels": {
            name: grid(p) for name, p in zip(("low", "model", "high"), (lo, model, hi), strict=True)
        },
        "tails": curves,
        "radius": round(radius, 10),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    data = json.dumps(build(study.cases()), allow_nan=False, separators=(",", ":")) + "\n"
    if parser.parse_args().write:
        PATH.write_text(data, encoding="utf8")
    elif PATH.read_text(encoding="utf8") != data:
        raise SystemExit("Mismatched values. Inspect before updating the paper.")
