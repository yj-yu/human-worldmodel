# SPDX-License-Identifier: MIT
"""Reproduce each boundary separately. Only 'score' decodes second-day C values."""

from __future__ import annotations

import argparse
import importlib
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
import development
import display
import display_scores
import prepare
import records
import scoring
import training


def quick():
    """Check synthetic examples and aggregate reports without pytest, ICU archives or encoder files."""
    cases = 0
    for path in sorted(Path(__file__).parent.glob("test_*.py")):
        module = importlib.import_module(path.stem)
        if Path(module.__file__).resolve() != path.resolve():
            raise ImportError(f"Test name collision for {path.name}")
        for name, test in sorted(vars(module).items()):
            if name.startswith("test_") and callable(test):
                test()
                cases += 1
    print("Checks passed", cases)


def locked_forecast(folder, notes, output):
    kernels = display.similarities(notes)
    ids, h, p, s, q, _, p0, y0 = prepare.prepare(folder, include_c=True)
    evidence, recipients, draws = display.generate(p, s, p0, y0, kernels)
    lock = {
        "source": records.verify(records.source(folder, "c"), "c"),
        "ids": aggregate.numeric(ids),
        "observed": prepare.history_counts(h),
        "input": aggregate.numeric(h.matrix()),
        "last": aggregate.numeric(h.labs()),
        "forecasts": {k: aggregate.numeric(v) for k, v in p.items()},
        "display": evidence,
    }
    aggregate.emit("forecast", lock, output)
    return ids, h, p, s, q, recipients, draws


def score(folder, notes, output):
    """Neither writing nor replacing the C prediction lock is permitted here."""
    if not aggregate.reference("forecast").is_file():
        raise ValueError("Prediction lock missing")
    ids, h, p, s, q, recipients, draws = locked_forecast(folder, notes, None)
    # This is the only call that can decode later values in C.
    y = records.outcomes(folder, "c", ids)
    aggregate.emit("points", scoring.evaluate(h, p, y, s, q), output)
    aggregate.emit(
        "displays", display_scores.evaluate(draws, recipients, h.labs(), y), output
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "stage",
        choices=("test", "fetch", "development", "calibration", "forecast", "score"),
    )
    parser.add_argument("--data", type=Path, help="outside the checkout")
    parser.add_argument(
        "--split",
        choices=tuple(records.CATALOG),
        nargs="+",
        help="public archives to fetch",
    )
    parser.add_argument("--notes", type=Path, help="offline synthetic text vectors")
    parser.add_argument(
        "--write",
        type=Path,
        help="save fresh aggregates elsewhere instead of comparing",
    )
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable Python assertions")
    if args.stage == "test":
        quick()
        return
    if not args.data:
        parser.error("Pass --data")
    folder = records.external(args.data)
    if args.stage == "fetch":
        if not args.split:
            parser.error("Specify --split a b or c")
        for name in args.split:
            records.download(folder, name)
        return
    if args.split:
        parser.error("Splits are fixed for all other stages")
    if args.stage == "development":
        dev = development.read(folder)
        report, _ = training.fit(dev)
        aggregate.emit("development", report, args.write)
    elif args.stage == "calibration":
        prepare.prepare(folder, write_calibration=args.write)
    else:
        if not args.notes:
            parser.error("Pass --notes")
        if args.stage == "forecast":
            locked_forecast(folder, args.notes, args.write)
        else:
            score(folder, args.notes, args.write)


if __name__ == "__main__":
    main()
