# SPDX-License-Identifier: MIT
"""Test whether triples can close three remaining average-error gaps."""

from __future__ import annotations

import argparse
import json
import os
from collections import Counter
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
import budget_forecast as bf
import held_profiles as hp
import held_score as hs
import held_time as ht
import personal_time as pt
import scoring
import screen_exact as exact
import screen_report as sr
import systematic as sy

ORIGINAL = "f8a84dc442685486e8f102eb2cda0c97a0cbd6a8a84fe1faf174fdd85ba7f181"


def adjudicate(codes, variance, previous):
    rows = [
        sr.assess(hp.PATTERNS[row], v) for row, v in zip(codes, variance, strict=True)
    ]
    replay = {"n": len(rows), **sr.summarize(rows, repeats=scoring.REPEATS)}
    if aggregate.digest(replay) != aggregate.digest(previous):
        raise ValueError("Sizes changed")
    statuses = Counter()
    final = []
    for row, (choices, _, _) in zip(codes, rows, strict=True):
        choice = choices["mean"]
        m = choice.size
        if not choice.certified:
            if choice.lower != 3 or choice.size != 4:
                raise ValueError("Expected only a 3 versus 4 question")
            status = exact.adjudicate(hp.PATTERNS[row])
            statuses[status] += 1
            if status == "attained":
                m = 3
        final.append(m)
    n = len(final)
    bootstrap = np.concatenate(
        [
            w @ np.array(final) / n
            for w in scoring.boot(n, seed=hs.SEED, repeats=scoring.REPEATS)
        ]
    )
    return {
        "n": n,
        "examined": sum(statuses.values()),
        "status": dict(statuses),
        "certified": n - statuses["unresolved"],
        "achieved_histogram": sr.first_counts(final),
        "mean_size": np.mean(final),
        "mean_size_interval": scoring.ci(bootstrap),
    }


def run(data, demo, notes):
    previous = json.loads(aggregate.reference("screen_size").read_text())
    reference = json.loads(aggregate.reference("budget").read_text())
    lock, banks, populations = bf.forecast(data, demo, notes)
    if (
        aggregate.digest(previous) != ORIGINAL
        or previous["baseline"] != sy.FROZEN
        or aggregate.digest(reference) != sy.FROZEN
        or aggregate.digest(lock) != reference["forecast"]
    ):
        raise ValueError("Earlier studies changed")
    eligible = {
        site: use & panel.mask[:, bf.COLS].all(1)
        for site, (panel, use, _) in pt.evaluation(data, demo, populations).items()
    }
    results = {}
    for site, methods in banks.items():
        results[site] = {}
        for method in bf.SCHEMES:
            print("Checking size certificates", site, method, flush=True)
            bank = methods[method, 24]
            rows = eligible[site][bank.rows]
            results[site][method] = adjudicate(
                bank.codes[rows], bank.variance[rows], previous["cohorts"][site][method]
            )
    return {
        "labs": ht.LABS,
        "units": ht.UNITS,
        "baseline": ORIGINAL,
        "bootstrap": previous["bootstrap"],
        "cohorts": results,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("data", "eicu", "notes"):
        p.add_argument("--" + key, type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    aggregate.emit("screen_triples", run(args.data, args.eicu, args.notes), args.output)


if __name__ == "__main__":
    main()
