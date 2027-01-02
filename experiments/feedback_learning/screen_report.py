# SPDX-License-Identifier: MIT
"""Aggregate how many examples a bank needs to match eight independent cases."""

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
import screen_size as size
import small_display as sd
import systematic as sy


def first_counts(seq):
    return np.bincount(seq, minlength=9)[1:]


def summarize(rows, *, repeats):
    if not rows:
        raise ValueError("Empty bank list")
    result = {}
    for name in ("mean", "each"):
        choices = [r[name] for r, _, _ in rows]
        lower = np.array([c.lower for c in choices])
        found = np.array([c.size for c in choices])
        certified = lower == found
        values = np.column_stack([found, certified])
        cloud = np.concatenate(
            [
                w @ values / len(rows)
                for w in scoring.boot(len(rows), seed=hs.SEED, repeats=repeats)
            ]
        )
        a, b = scoring.ci(cloud)
        forced = sum(v[name] for _, v, _ in rows)
        fail = sum(v[name] for _, _, v in rows)
        if not (forced <= fail <= len(rows)) or np.any(found < lower):
            raise ArithmeticError("Invalid integer certificate")
        result[name] = {
            "lower_bound_histogram": first_counts(lower),
            "achieved_histogram": first_counts(found),
            "mean_lower": lower.mean(),
            "mean_size": found.mean(),
            "mean_size_interval": [a[0], b[0]],
            "fraction_certified": certified.mean(),
            "certified_interval": [a[1], b[1]],
            "certified": int(certified.sum()),
            "mean_gap": (found - lower).mean(),
            "method_counts": dict(Counter(c.method for c in choices)),
            "three_failed": int(fail),
            "three_impossible": int(forced),
        }
    return result


def assess(bits, variance):
    table = sd.screens(bits)
    x = table[1].counts
    n = len(x)
    c = x.sum(0)
    p = c / n
    # Cross-check the locked marginal variance integrals at all eight sizes.
    v = np.array([np.mean((s.counts / m - p) ** 2) for m, s in table.items()])
    np.testing.assert_allclose(
        variance[sd.CURVES.index("coupled")], v, atol=1e-12, rtol=0
    )
    picked = size.choose(bits, table)

    def failed(slack):
        return {"each": bool(slack.min() < 0), "mean": bool(slack.sum() < 0)}

    return (
        picked,
        failed(size.integer_slack(c, n, 3)),
        failed(size.slack(table[3].counts, c, n, 3)),
    )


def evaluate(codes, variances, *, repeats=scoring.REPEATS):
    if len(codes) < hs.MIN_PANEL or codes.shape[1] != 128:
        raise ValueError("Different population")
    inputs = hp.PATTERNS[codes]
    rows = [assess(x, v) for x, v in zip(inputs, variances, strict=True)]
    return {"n": len(rows), **summarize(rows, repeats=repeats)}


def historical(folder, demo, notes):
    report = json.loads(aggregate.reference("budget").read_text())
    lock, banks, populations = bf.forecast(folder, demo, notes)
    if (
        aggregate.digest(report) != sy.FROZEN
        or aggregate.digest(lock) != report["forecast"]
    ):
        raise ValueError("Different reference")
    use = {
        site: eligible & panel.mask[:, bf.COLS].all(1)
        for site, (panel, eligible, _) in pt.evaluation(
            folder, demo, populations
        ).items()
    }
    result = {}
    for site, splits in banks.items():
        result[site] = {}
        for method in bf.SCHEMES:
            bank = splits[method, 24]
            mask = use[site][bank.rows]
            ref = report["cohorts"][site][method]
            if mask.sum() != ref["n"]:
                raise ValueError("Different sample")
            for i, curve in enumerate(sd.CURVES):
                original = ref["budget"]["curves"][curve]["variance"]
                np.testing.assert_allclose(
                    original, bank.variance[mask, i].mean(0), atol=1e-9, rtol=0
                )
            print("Checking candidate banks", site, method, flush=True)
            result[site][method] = evaluate(bank.codes[mask], bank.variance[mask])
    return {"baseline": sy.FROZEN, "cohorts": result}


def held_checks(codes):
    """A second site. This function receives signs of candidates, never outcomes."""
    variance = np.array([sd.variances(hp.PATTERNS[row]) for row in codes])
    curves = {k: {"variance": variance[:, i].mean(0)} for i, k in enumerate(sd.CURVES)}
    reference = {"n": len(codes), "budget": {"curves": curves}}
    ordered = sy.evaluate(codes, variance, reference)
    confirm = all(
        ordered["contrasts"][key]["simultaneous"][1] < 0
        for key in ("best_order", "independent_8")
    )
    return {
        "both_improved": bool(confirm),
        "orders": ordered,
        "sizes": evaluate(codes, variance),
    }


def held_site(folder, hospital, notes):
    """Secondary check after completion and reconstruction of the primary report."""
    import held

    if not aggregate.reference("held_scores").is_file():
        raise ValueError("Original held analysis is incomplete")
    status, x, model, points, banks = held.frozen(folder, hospital, notes, None)
    clock, y = ht.outcomes(hospital, status)
    report = hs.evaluate(model, points, banks, x, clock, y)
    aggregate.emit("held_scores", report)
    complete = (
        (x[:, 0] >= 18) & (clock == "ok") & scoring.observed_mask(points.last, y).all(1)
    )
    if complete.sum() != report["complete_repeats"] or np.any(
        complete & ~banks.recipients
    ):
        raise ValueError("Different eligibility")
    codes = banks.codes[complete[banks.recipients]]
    result = {"baseline": aggregate.digest(report), "n": len(codes)}
    if len(codes) < hs.MIN_PANEL:
        return {**result, "reason": "insufficient complete panels"}
    return {**result, **held_checks(codes)}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", required=True, type=Path)
    p.add_argument("--notes", required=True, type=Path)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--eicu", type=Path)
    g.add_argument("--hospital", type=Path)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    if args.eicu:
        key = "screen_size"
        results = historical(args.data, args.eicu, args.notes)
    else:
        key = "held_size"
        results = held_site(args.data, args.hospital, args.notes)
    aggregate.emit(
        key,
        {
            "labs": ht.LABS,
            "units": ht.UNITS,
            "benchmark": size.TARGET,
            "bootstrap": {"seed": hs.SEED, "replicates": scoring.REPEATS},
            "sizes": list(range(1, size.TARGET + 1)),
            **results,
        },
        args.output,
    )


if __name__ == "__main__":
    main()
