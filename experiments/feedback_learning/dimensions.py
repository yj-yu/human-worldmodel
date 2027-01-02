# SPDX-License-Identifier: MIT
"""Retrospective time-split follow-up to the NCHS group audit."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

import aggregate
import body_dimensions as bd
import records
import survey


def run(folder, download=False):
    data = {}
    frames = {}
    n = {}
    for cycle in "EFGHI":
        raw, frames[cycle] = survey.read(folder, download, cycle, size=True)
        mask = (np.isfinite(raw[:, 10:]) & (raw[:, 10:] > 0)).all(1)
        data[cycle] = raw[mask]
        n[cycle] = {"original": len(raw), "kept": mask.sum(), "omitted": (~mask).sum()}
    studies = {}
    for cycle in "GHI":
        test = data[cycle]
        reference = None
        sample = {}
        for rolling in (False, True):
            fit = bd.training(data, cycle, rolling)
            keys = fit[0]
            if keys in sample:
                continue
            pred = bd.predict(fit, test)
            sample[keys] = {
                "training_n": len(fit[2]),
                "digest": aggregate.numeric(pred),
                "results": bd.study(test, pred, frames[cycle], reference),
            }
            reference = pred
        studies[cycle] = sample
    return {
        "labs": ["Second plasma glucose"],
        "units": ["mg/dL"],
        "method": bd.MODELS,
        "paired": bd.PAIRS,
        "gap": ["full minus overall", "change from base"],
        "period": {
            "E": "2007-08",
            "F": "2009-10",
            "G": "2011-12",
            "H": "2013-14",
            "I": "2015-16",
        },
        "counts": n,
        "study": studies,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--download", action="store_true")
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    info = run(records.external(args.data), args.download)
    aggregate.emit("dimensions", info, args.output)


if __name__ == "__main__":
    main()
