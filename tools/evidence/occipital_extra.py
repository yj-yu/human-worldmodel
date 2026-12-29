"""Supplementary, after the primary contrast. Never score or refit on the repeated controls."""

import argparse
import json

import numpy as np

from . import occipital as m
from .occipital_score import PREDICTIONS, errors, rounded

HERE = m.HERE
OUT = HERE / "occipital_extra.json"
SOURCE = {
    "study": "Hwang et al. Diabetes 2019, Figure 1 panels A and C",
    "doi": "10.2337/db18-0722",
    "source": "https://cdn.ncbi.nlm.nih.gov/pmc/blobs/bb8a/6302539/c52303469c9d/db180722f1.jpg",
    "sha256": "3ad7fa4a5dee458a61be02452ea0c3fe9df12d0c8feb42081276291ec4a293ea",
    "pixels": [724, 532],
    "marker": "Black circle. Approximate centre in pixels. Squares excluded (controls shared with the 2017 paper).",
    "n": 14,
    "group": "type 1 diabetes",
    "plasmaAxis": {"x0": 49.5, "x120": 298, "zero": 206.5, "top": 40.5, "max": 15},
    "brainAxis": {"x0": 50.5, "x120": 302.5, "zero": 486.5, "top": 304.5, "max": 2.5},
    "plasmaMin": [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120],
    "brainMin": [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120],
    "plasmaY": [139, 96, 77.5, 67.5, 62.5, 59, 57.5, 58.5, 60.5, 61, 62.5, 63.5, 62],
    "brainY": [467, 456, 439, 429, 418, 408, 415.5, 399, 407.5, 408, 405, 417.5],
}


def calculate():
    if m.digest(m.LOCK) != PREDICTIONS:
        raise ValueError("Use the original frozen training fit")
    frozen = json.loads(m.LOCK.read_text(encoding="utf8"))["clocks"]
    p = m.values(SOURCE["plasmaY"], SOURCE["plasmaAxis"])
    y = m.values(SOURCE["brainY"], SOURCE["brainAxis"])
    times = tuple(SOURCE["plasmaMin"])
    assert times[1:] == tuple(SOURCE["brainMin"]) == tuple(m.ENDS)
    out = {}
    for clock, entries in frozen.items():
        results = {}
        for model, row in entries.items():
            selected = np.flatnonzero(m.GRID[model] == row["minutes"])
            assert len(selected) == 1
            params = (selected, np.array([row["gain"]]))
            curve = m.predict(times, p, params, model, clock)[0]
            results[model] = {"prediction": curve.tolist(), **errors(curve, y)}
        out[clock] = results
    return rounded(
        {
            "source": SOURCE,
            "modelSha256": PREDICTIONS,
            "plasma": p.tolist(),
            "change": y.tolist(),
            "unit": "mmol/L",
            "clocks": out,
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    doc = calculate()
    m.save(OUT, doc, parser.parse_args().check)
    for clock, rows in doc["clocks"].items():
        for key, r in rows.items():
            print(clock, key, *[f"{r[k]:.4f}" for k in ("mae", "bias", "early", "late")])
