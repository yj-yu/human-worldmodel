# SPDX-License-Identifier: MIT
"""All 720 lexicographic orders. Only membership of the follow-up panel matters."""

from __future__ import annotations

import argparse
import json
import os
from itertools import permutations
from pathlib import Path

for key in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[key] = "1"

import numpy as np

import aggregate
import budget_forecast as bf
import budget_score as bs
import held_profiles as hp
import held_score as hs
import held_time as ht
import personal_time as pt
import scoring
import small_display as sd

FROZEN = "a4a9558c1d79a214eeddbcc5be1911aace85b31eb7fef9973093ea242f16b4f5"
ORDERS = np.array(
    [
        np.argsort(hp.PATTERNS[:, list(order)] @ hp.BITS[::-1])
        for order in permutations(range(ht.D))
    ],
    dtype=np.uint8,
)
WEIGHTS = hp.PATTERNS.sum(1)
BY_COUNT = ORDERS[0, np.argsort(WEIGHTS[ORDERS[0]], kind="stable")]
DIST = (
    hp.PATTERNS.sum(1)[None, :]
    + hp.PATTERNS.sum(1)[:, None]
    - 2 * (hp.PATTERNS @ hp.PATTERNS.T)
).astype(np.int8)
OTHERS = ("best_order", "given_order", "by_count", "distance", "independent_8")


def variance3(rows, single):
    """Average over the continuous phase exactly.

    All three unordered pairs have the same expected Hamming distance.
    At spacing 1/3 this is the linear interpolation of two integer lags.
    """
    k = rows.shape[-1]
    step, r = divmod(k, 3)

    def gap(skip):
        return DIST[rows, np.roll(rows, -skip, axis=-1)].sum(axis=-1)

    gap_sum = (3 - r) * gap(step) + r * gap(step + 1)
    return single - gap_sum / (9 * k * ht.D)


def sorted_rules(codes):
    """The first column is an envelope selected on the bank with no outcomes."""
    counts = np.bincount(codes, minlength=hp.N)
    p = counts @ hp.PATTERNS / len(codes)
    one = (p * (1 - p)).mean()
    ordered = np.repeat(ORDERS.ravel(), counts[ORDERS].ravel()).reshape(len(ORDERS), -1)
    result = variance3(ordered, one)
    by_count = variance3(np.repeat(BY_COUNT, counts[BY_COUNT]), one)
    return np.array([result.min(), result[0], by_count, variance3(codes, one), one / 8])


def evaluate(codes, variances, reference, *, repeats=scoring.REPEATS):
    n = len(codes)
    if n != reference["n"] or n < hs.MIN_PANEL:
        raise ValueError("Different or insufficient follow-up panels")
    previous = reference["budget"]["curves"]
    for i, k in enumerate(sd.CURVES):
        np.testing.assert_allclose(
            variances[:, i].mean(0), previous[k]["variance"], rtol=0, atol=1e-9
        )
    base = variances[:, sd.CURVES.index("coupled"), 2]
    floor = variances[:, sd.CURVES.index("lower_bound"), 2]
    other = np.stack([sorted_rules(row) for row in codes])
    if np.any(other[:, :4] < floor[:, None] - 1e-12) or np.any(
        other[:, 0] > other[:, 1] + 1e-12
    ):
        raise ArithmeticError("Invalid systematic variance")
    np.testing.assert_allclose(other[:, 4], variances[:, 0, 7], rtol=0, atol=1e-12)
    delta = base[:, None] - other
    ci, band, factor = bs.bands(delta[:, :, None], repeats)
    out = {
        "n": n,
        "coupled": base.mean(),
        "lower_bound": floor.mean(),
        "coupled_excess": (base - floor).mean(),
        "simultaneous_multiplier": factor,
        "contrasts": {},
    }
    for i, name in enumerate(OTHERS):
        gap = delta[:, i]
        out["contrasts"][name] = {
            "variance": other[:, i].mean(),
            "above_three_position_bound": (other[:, i] - floor).mean()
            if i < 4
            else None,
            "coupled_minus_method": gap.mean(),
            "ci95": ci[:, i, 0],
            "simultaneous": band[:, i, 0],
            "coupled_better": int((gap < -1e-12).sum()),
            "tied": int((abs(gap) <= 1e-12).sum()),
            "other_better": int((gap > 1e-12).sum()),
        }
    return out


def compare(folder, demo, notes, output=None):
    reference = json.loads(aggregate.reference("budget").read_text())
    lock, banks, sites = bf.forecast(folder, demo, notes)
    if aggregate.digest(reference) != FROZEN or reference[
        "forecast"
    ] != aggregate.digest(lock):
        raise ValueError("Different original study")
    mask = {
        site: use & panel.mask[:, bf.COLS].all(1)
        for site, (panel, use, _) in pt.evaluation(folder, demo, sites).items()
    }
    results = {}
    for site, methods in banks.items():
        results[site] = {}
        for scheme in bf.SCHEMES:
            print("Integrating all field orders", site, scheme, flush=True)
            bank = methods[scheme, 24]
            take = mask[site][bank.rows]
            results[site][scheme] = evaluate(
                bank.codes[take],
                bank.variance[take],
                reference["cohorts"][site][scheme],
            )
    aggregate.emit(
        "systematic",
        {
            "labs": ht.LABS,
            "units": ht.UNITS,
            "baseline": FROZEN,
            "orders": len(ORDERS),
            "bootstrap": {"seed": hs.SEED, "replicates": scoring.REPEATS},
            "cohorts": results,
        },
        output,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--eicu", type=Path, required=True)
    p.add_argument("--notes", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    compare(args.data, args.eicu, args.notes, args.output)


if __name__ == "__main__":
    main()
