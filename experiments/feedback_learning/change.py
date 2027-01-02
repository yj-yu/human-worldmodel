# SPDX-License-Identifier: MIT
"""Check small-sample forecasts of the next day's blood test medians."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

for env in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[env] = "1"

import numpy as np

import aggregate
import change_forecast as cf
import change_score
import held
import held_source
import held_time as ht
import personal_fit
import personal_time as pt
import scoring


def evaluate(lock, predictions, truth):
    scales = np.array(lock["fit"]["scales"])
    return {
        "labs": lock["fit"]["labs"],
        "units": lock["fit"]["units"],
        "scales": scales,
        "forecast": aggregate.digest(lock),
        "sites": {
            name: change_score.comparison(
                predictions[name], p.y, p.mask & keep[:, None], scales
            )
            for name, (p, keep, _) in truth.items()
        },
    }


def previous(data, demo, output, *, score):
    a = cf.seven(data)
    sites = pt.populations(data, demo)
    inputs = {k: v[1][:, -1] for k, v in sites.items()}
    report, hashes, predictions = cf.run(a, inputs, personal_fit.SIZES)
    lock = {
        "labs": a.names,
        "units": a.units,
        "fit": report,
        "order": {k: aggregate.numeric(v[0]) for k, v in sites.items()},
        "predictions": hashes,
    }
    aggregate.emit("change_forecast", lock, None if score else output)
    if score:
        truth = pt.evaluation(data, demo, sites)
        aggregate.emit("change", evaluate(lock, predictions, truth), output)


def extra(data, hospital, notes, output, *, score):
    """Leave the original experiment intact, including all its scoring gates."""
    if held_source.SAMPLE_SHA is None:
        raise ValueError("Wait for the complete sample digest")
    development = aggregate.reference("change_hourly_fit")
    forecast = aggregate.reference("held_forecast")
    if not development.is_file() or not forecast.is_file():
        raise ValueError("Require source fits and the original first-day lock")
    original = json.loads(forecast.read_text())
    if held_source.digest(hospital) != original["sample"]:
        raise ValueError("Different hospital sample")
    status, x = ht.history(hospital)
    if (
        aggregate.numeric(x) != original["features"]
        or aggregate.digest(status) != original["clock_digest"]
    ):
        raise ValueError("First-day features changed")
    a = cf.six(data)
    report, hashes, predictions = cf.run(a, {"hourly": x}, (cf.SMALL,))
    aggregate.emit("change_hourly_fit", report)
    lock = {
        "labs": a.names,
        "units": a.units,
        "fit": aggregate.digest(report),
        "original_forecast": aggregate.digest(original),
        "predictions": hashes,
    }
    aggregate.emit("change_hourly_forecast", lock, None if score else output)
    if score:
        if not aggregate.reference("held_scores").is_file():
            raise ValueError("Score the original experiment first")
        held.score(data, hospital, notes, None)
        clock, y = ht.outcomes(hospital, status)
        use = (clock == "ok") & (x[:, 0] >= 18)
        mask = scoring.observed_mask(ht.last(x), y) & use[:, None]
        scores = change_score.comparison(predictions["hourly"], y, mask, a.scales())
        aggregate.emit(
            "change_hourly",
            {
                "labs": a.names,
                "units": a.units,
                "scales": a.scales(),
                "forecast": aggregate.digest(lock),
                "sites": {"hourly": scores},
            },
            output,
        )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "stage",
        choices=("development", "forecast", "score", "hourly-forecast", "hourly-score"),
    )
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--eicu", type=Path)
    p.add_argument("--hospital", type=Path)
    p.add_argument("--notes", type=Path)
    p.add_argument("--output", type=Path, help="outside the repo, omit to verify")
    args = p.parse_args()
    if args.stage == "development":
        if args.eicu or args.hospital or args.notes:
            p.error("Use only the fitting archive")
        cf.development(args.data, args.output)
    elif args.stage.startswith("hourly-"):
        score = args.stage == "hourly-score"
        if not args.hospital or args.eicu or bool(args.notes) != score:
            p.error("Pass --hospital, add --notes for hourly-score only")
        extra(args.data, args.hospital, args.notes, args.output, score=score)
    else:
        if args.hospital or args.notes or not args.eicu:
            p.error("Pass --eicu and the 2012 source only")
        previous(args.data, args.eicu, args.output, score=args.stage == "score")


if __name__ == "__main__":
    main()
