# SPDX-License-Identifier: MIT
"""Can a small screen retain the gain from a longer patient history?"""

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
import budget_forecast as bf
import personal_time as pt


def score(folder, demo, notes, output=None):
    import budget_score as bs

    lock, banks, sites = bf.forecast(folder, demo, notes)
    truth = pt.evaluation(folder, demo, sites)
    aggregate.emit("budget", bs.evaluate(lock, banks, truth), output)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("stage", choices=("forecast", "score"))
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--eicu", type=Path, required=True)
    p.add_argument("--notes", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    work = bf.forecast if args.stage == "forecast" else score
    work(args.data, args.eicu, args.notes, args.output)


if __name__ == "__main__":
    main()
