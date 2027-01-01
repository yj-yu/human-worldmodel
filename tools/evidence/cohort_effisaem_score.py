"""Evaluate signed EFFISAEM changes with the pre-scoring plan and frozen file."""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import cohort_effisaem as sim
from . import cohort_effisaem_outcomes as obs
from . import cohort_effisaem_source as src
from .cohort_pioneer_score import gap_bounds
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")


def compare(pred, y):
    return {
        "prediction": pred,
        "error": pred - y,
        "absolute": abs(pred - y),
        "vs_equal": abs(pred - y) - abs(y),
    }


def half(v):
    return 0.5 * 10 ** (-v["digits"])


def contrast(name, data, pred):
    i, j = sim.CONTRASTS[name]
    a, b = data["a1c"][i], data["a1c"][j]
    y = a["change"] - b["change"]
    if not a["consistent"] or not b["consistent"]:
        raise ValueError("Review subtraction before scoring")

    def check(lo, hi):
        return {"lo": lo, "hi": hi, "vs_equal": gap_bounds(0.0, pred, lo, hi)}

    width = half(a) + half(b)
    radius = math.hypot(a["hi"] - a["lo"], b["hi"] - b["lo"]) / 2
    return {
        "first": i,
        "second": j,
        "observed": y,
        "subtraction": a["subtraction"] - b["subtraction"],
        "equal_error": abs(y),
        **compare(pred, y),
        "rounding": check(y - width, y + width),
        "interval_endpoints": check(a["lo"] - b["hi"], a["hi"] - b["lo"]),
        "independent_normal": check(y - radius, y + radius),
    }


def score(locked, d):
    if not all(s["consistent"] for s in [*d["a1c"].values(), d["fpg_mmol"]]):
        raise ValueError("Review signs and changes before scoring")
    forecast = locked["main"]
    cells = forecast["groups"]
    changes = {k: v["change"] for k, v in d["a1c"].items()}
    errors = {k: cells[k]["a1c"] - val for k, val in changes.items()}
    partitions = {}
    for name, keys in src.FAMILIES.items():
        e = np.array([errors[k] for k in keys])
        h = np.array([changes[k] for k in keys])
        values = np.array([cells[k]["a1c"] for k in keys])
        partitions[name] = {
            "mae": np.mean(abs(e)),
            "centered_mae": np.mean(abs(e - errors["all"])),
            "equal_centered_mae": np.mean(abs(h - changes["all"])),
            "span_predicted": np.ptp(values),
            "span_observed": np.ptp(h),
        }
    signed = {
        k: contrast(k, d, forecast["contrast"][k]["delta_a1c"]) for k in sim.CONTRASTS
    }
    y = d["fpg_mmol"]["change"] * sim.r.MM
    guess = cells["all"]["fpg"]
    return {
        "contrasts": signed,
        "cells": {
            k: {
                "observed": v,
                "predicted": cells[k]["a1c"],
                "error": errors[k],
                "absolute": abs(errors[k]),
                "centered_error": errors[k] - errors["all"],
            }
            for k, v in changes.items()
        },
        "partitions": partitions,
        "glucose_mg_dl": {"observed": y, "predicted": guess, "error": guess - y},
        "sensitivity": {
            k: {
                "a1c_error": v["mean"]["a1c"] - changes["all"],
                "fpg_error": v["mean"]["fpg"] - y,
                **{
                    z: compare(v["contrast"][z]["delta_a1c"], signed[z]["observed"])
                    for z in sim.CONTRASTS
                },
            }
            for k, v in locked["sensitivity"].items()
        },
    }


def build():
    d = obs.read()
    return simplify(
        {
            "inputs": {
                p.name: sha256(p.read_bytes()).hexdigest()
                for p in (sim.FILE, src.FILE, obs.FILE)
            },
            **score(sim.read(), d),
        }
    )


def read():
    return json.loads(FILE.read_bytes())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    d = build()
    if cli.parse_args().write:
        FILE.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    if d != read():
        raise ValueError("Review recorded errors")
    for k, z in d["contrasts"].items():
        print(k, z)
    print(d["partitions"], d["glucose_mg_dl"])


if __name__ == "__main__":
    main()
