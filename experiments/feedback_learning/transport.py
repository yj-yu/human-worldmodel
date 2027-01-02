# SPDX-License-Identifier: MIT
"""Run the separate transfer protocol after checking the prediction fingerprints."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

for key in (
    "OPENBLAS_NUM_THREADS",
    "OMP_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[key] = "1"

import numpy as np

import aggregate
import eicu
import records
import scoring
import transfer

SEED = 198345
PANELS = {"seven": (0, 1, 2, 3, 4, 6, 7), "all": tuple(range(8))}
MODELS = ("last", *transfer.INTERFACES)
COMPARE = (("masked", "last"), ("refit", "last"), ("refit", "masked"))


def assess(predictions, y, rows, scales, intervals, *, repeats=scoring.REPEATS):
    obs = y[rows]
    ok = scoring.observed_mask(predictions["last"][rows], obs)
    indices = np.flatnonzero(ok.sum(0) >= 100)
    n = len(obs)
    counts = ok.sum(0)
    panels = {k: idx for k, idx in PANELS.items() if all(counts[j] >= 100 for j in idx)}
    result = {
        "people": n,
        "eligible": counts,
        "any": int(ok.any(1).sum()),
        "complete": int(ok.all(1).sum()),
        "assays": {},
        "panels": {},
    }
    if len(indices) == 0:
        return result
    delta = np.stack([predictions[k][rows] - obs for k in MODELS], axis=1)
    if not np.isfinite(delta.transpose(0, 2, 1)[ok]).all():
        raise ValueError("Forecast missing")
    loss = np.abs(delta)
    for j in indices:
        measured = ok[:, j]
        stats = {}
        for i, name in enumerate(MODELS):
            a = delta[measured, i, j]
            record = {"mae": float(np.abs(a).mean()), "bias": float(a.mean())}
            if name in intervals:
                r = intervals[name]["radius"][j]
                hits = np.abs(a) <= r
                record.update(
                    {
                        "hits": int(hits.sum()),
                        "coverage": float(hits.mean()),
                        "width": 2 * r,
                    }
                )
            stats[name] = record
        result["assays"][records.LABS[j]] = stats
    if not panels:
        return result
    reps = []
    pack = np.where(ok[:, None, :], loss / scales, 0.0).reshape(n, -1)
    for w in scoring.boot(n, seed=SEED, repeats=repeats):
        count = w @ ok
        if np.any(count[:, indices] == 0):
            raise ValueError("Unsupported resample")
        reps.append(
            (w @ pack).reshape(len(w), len(MODELS), -1)
            / np.maximum(count[:, None, :], 1)
        )
    resampled = np.concatenate(reps)
    for name, ix in panels.items():
        summary = resampled[:, :, ix].mean(2)
        value = (np.nanmean(loss[:, :, ix], 0) / scales[list(ix)]).mean(1)
        contrasts = {}
        for a, b in COMPARE:
            i, j = MODELS.index(a), MODELS.index(b)
            contrasts[f"{a}-{b}"] = {
                "difference": value[i] - value[j],
                "ci95": scoring.ci(summary[:, i] - summary[:, j]),
            }
        result["panels"][name] = {
            "assays": [records.LABS[j] for j in ix],
            "loss": dict(zip(MODELS, value, strict=True)),
            "contrasts": contrasts,
        }
    return result


def score(source, folder, output):
    if not aggregate.reference("transfer_forecast").is_file():
        raise ValueError("Missing transfer prediction lock")
    (c, h, pc), (ids, pe), s, q = transfer.prediction_lock(source, folder, None)
    keep, cohort, y, skipped = eicu.targets(folder, ids)
    external = assess(pe, y, keep, s, q)
    yc = records.outcomes(source, "c", c)
    internal = assess(pc, yc, h.get("Age") >= 18, s, q)
    aggregate.emit(
        "transfer",
        {
            "scales": s,
            "seed": SEED,
            "replicates": scoring.REPEATS,
            "eicu_selection": cohort,
            "eicu_second_day_unit_conflicts": skipped,
            "eicu": external,
            "c": internal,
        },
        output,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("fetch", "forecast", "score"))
    parser.add_argument("--data", type=Path, help="2012 source folder")
    parser.add_argument(
        "--eicu", type=Path, required=True, help="separate folder outside the checkout"
    )
    parser.add_argument("--write", type=Path)
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable assertions")
    folder = records.external(args.eicu)
    if args.stage == "fetch":
        eicu.download(folder)
        return
    if not args.data:
        parser.error("Pass --data")
    source = records.external(args.data)
    if args.stage == "forecast":
        transfer.prediction_lock(source, folder, args.write)
    else:
        score(source, folder, args.write)


if __name__ == "__main__":
    main()
