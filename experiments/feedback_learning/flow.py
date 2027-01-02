# SPDX-License-Identifier: MIT
"""Reconstruct the oral challenge fits, preserving the held-person boundary."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

for key in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[key] = "1"

import aggregate
import flow_fit as ff
import records


def fit(folder, output):
    # Only this step needs the two spreadsheet dependencies.
    from tools.evidence import glucose_transit_study as study

    obs, _ = study.measurements(records.external(folder))
    folds, proof = ff.lock_fits(obs)
    lock = {
        "labs": ["exogenous appearance", "plasma glucose change"],
        "units": ["g/min", "mg/dL"],
        "people": len(obs),
        "visits": len(obs) * obs.shape[1],
        "arm_order": ff.model.ARMS[:3],
        "minutes": ff.TIMES,
        "moves": ff.MOVES,
        "timing": ff.TIMING,
        "workbook": study.bath.SHEET,
        "guide": study.bath.GUIDE,
        "source": aggregate.numeric(obs),
        "model": records.fingerprint(Path(ff.model.__file__)),
        "inner_training_size": len(obs) - 2,
        "outer_training_size": len(obs) - 1,
        "selection": proof,
    }
    aggregate.emit("flow_fit", lock, output)
    return lock, folds, obs


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("stage", choices=("fit", "score"))
    p.add_argument("--bath", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    if args.stage == "fit":
        fit(args.bath, args.output)
    else:
        import flow_score

        lock, folds, obs = fit(args.bath, None)
        aggregate.emit("flow", flow_score.run(lock, folds, obs), args.output)


if __name__ == "__main__":
    main()
