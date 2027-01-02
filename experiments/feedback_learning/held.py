# SPDX-License-Identifier: MIT
"""Held hospital. Separate source fitting, prediction lock and day-two scoring."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

for env in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[env] = "1"

import aggregate
import held_fit
import held_profiles
import held_score
import held_source
import held_time as ht


def frozen(data, hospital, notes, output):
    """Check all source fits before reading any hospital history."""
    development, model, reference, observed = held_fit.prepare(data)
    aggregate.emit("held_development", development)
    kernels = held_profiles.similarities(notes)
    if held_source.SAMPLE_SHA is None:
        raise ValueError("Complete sample digest not yet recorded")
    sample = held_source.digest(hospital)
    status, x = ht.history(hospital)
    points = model.predict(x)
    evidence, banks = held_profiles.generate(
        points, reference, observed, model.scales, kernels
    )
    report = {
        "labs": ht.LABS,
        "units": ht.UNITS,
        "development": aggregate.digest(development),
        "listing": held_source.LIST_SHA,
        "sample": sample,
        "day_one": ht.counts(status),
        "clock_digest": aggregate.digest(status),
        "features": aggregate.numeric(x),
        "forecasts": points.hashes(),
        "bank": evidence,
    }
    aggregate.emit("held_forecast", report, output)
    return status, x, model, points, banks


def score(data, hospital, notes, output):
    if not aggregate.reference("held_forecast").is_file():
        raise ValueError("Prediction lock missing")
    status, x, model, points, banks = frozen(data, hospital, notes, None)
    # No other function in this driver can decode second-day measurements.
    clock, y = ht.outcomes(hospital, status)
    report = held_score.evaluate(model, points, banks, x, clock, y)
    aggregate.emit("held_scores", report, output)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("stage", choices=("development", "forecast", "score"))
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--hospital", type=Path)
    p.add_argument("--notes", type=Path)
    p.add_argument("--output", type=Path, help="outside the repo, omit to verify")
    args = p.parse_args()
    if args.stage == "development":
        if args.hospital or args.notes:
            p.error("source data only")
        report, *_ = held_fit.prepare(args.data)
        aggregate.emit("held_development", report, args.output)
    else:
        if not args.hospital or not args.notes:
            p.error("require --hospital and --notes")
        action = frozen if args.stage == "forecast" else score
        action(args.data, args.hospital, args.notes, args.output)


if __name__ == "__main__":
    main()
