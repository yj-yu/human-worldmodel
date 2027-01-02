# SPDX-License-Identifier: MIT
"""How much is the next block of a person's own tests worth?"""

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
import personal_forecast
import personal_time as pt


def score(folder, demo, output=None):
    import personal_score

    lock, predictions, sites = personal_forecast.forecast(folder, demo, None)
    truth = pt.evaluation(folder, demo, sites)
    report = personal_score.run(lock, predictions, truth)
    aggregate.emit("personal", report, output)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("stage", choices=("forecast", "score"))
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--eicu", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    work = personal_forecast.forecast if args.stage == "forecast" else score
    work(args.data, args.eicu, args.output)


if __name__ == "__main__":
    main()
