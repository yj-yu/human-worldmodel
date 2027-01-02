# SPDX-License-Identifier: MIT
"""Keep the evaluation cohort, laboratory events and sign thresholds fixed."""

from __future__ import annotations

import numpy as np

import aggregate
import budget_forecast as bf
import held_score as hs
import held_time as ht
import scoring
import small_display as sd


def losses(probabilities, z):
    """First score each language. Then average its losses with the other's."""
    result = {}
    for name, p in probabilities.items():
        if np.any((p < 0) | (p > 1)) or p.shape != z.shape:
            raise ArithmeticError("Invalid probability vector")
        result[name] = np.stack((abs(p - z), (p - z) ** 2), axis=2)
    for rule, suffix in (("fixed", ""), ("balanced", "_mean")):
        result[rule] = (result["en" + suffix] + result["ko" + suffix]) / 2
    return result


def directions(early, late, z, repeats):
    fields = {}
    comparisons = []
    for clock, probabilities in (("early", early), ("late", late)):
        for name, values in losses(probabilities, z).items():
            rule = f"{clock}_{name}"
            fields[rule] = values
            if name != "uniform":
                comparisons.append((rule, clock + "_uniform"))
            if clock == "late":
                comparisons.append((rule, "early_uniform"))
    pooled = {k: row.mean(1) for k, row in fields.items()}
    target = {key: pooled[key + "_uniform"][:, 1] for key in ("early", "late")}
    return {
        "columns": ["mismatch", "brier"],
        "rise": z.mean(0),
        "scores": {k: row.mean(0) for k, row in pooled.items()},
        "by_test": {k: row.mean(0) for k, row in fields.items()},
        "contrasts": hs.contrasts(pooled, comparisons, repeats),
    }, target


def first(curve):
    """First tested size doing strictly better than the reference."""
    better = np.flatnonzero(np.asarray(curve) < -1e-12)
    return int(better[0] + 1) if len(better) else None


def bands(difference, repeats):
    """Within a site and scheme account for the search across all four curves."""
    n, curves, sizes = difference.shape
    mean = difference.mean(0)
    cloud = np.concatenate(
        [
            w @ difference.reshape(n, -1) / n
            for w in scoring.boot(n, seed=hs.SEED, repeats=repeats)
        ]
    ).reshape(repeats, curves, sizes)
    se = cloud.std(0, ddof=1)
    dev = np.divide(abs(cloud - mean), se, out=np.zeros_like(cloud), where=se > 1e-14)
    q = np.quantile(dev.max((1, 2)), 0.95, method="linear")
    return scoring.ci(cloud), np.stack([mean - q * se, mean + q * se]), q


def budget(target, v0, v1, repeats):
    p0, p1 = target["early"], target["late"]
    full = p1[:, None, None] + v1
    delta = full - p0[:, None, None]
    mean = delta.mean(0)
    point, joint, q = bands(delta, repeats)
    curves = {}
    for j, name in enumerate(sd.CURVES):
        curves[name] = {
            "variance": v1[:, j].mean(0),
            "brier": full[:, j].mean(0),
            "difference": mean[j],
            "ci95": point[:, j],
            "simultaneous": joint[:, j],
            "first_better": first(mean[j]),
            "first_upper_below_zero": first(joint[1, j]),
        }
    early_two = p0[:, None] + v0[:, :, 1]
    later_two = full[:, :, 1]
    pair = hs.contrasts(
        {"early": early_two, "late": later_two}, [("late", "early")], repeats
    )
    gain = float((p0 - p1).mean())
    return {
        "early_full": p0.mean(),
        "late_full": p1.mean(),
        "gain": gain,
        "independent_m_must_exceed": v1[:, 0, 0].mean() / gain
        if gain > 1e-12
        else None,
        "simultaneous_multiplier": q,
        "curves": curves,
        "matched_budget_two": {
            "methods": sd.CURVES,
            "early": early_two.mean(0),
            "late": later_two.mean(0),
            **pair,
        },
    }


def evaluate_site(early, late, panel, use, repeats):
    eligible = use & panel.mask[:, bf.COLS].all(1)
    if np.any(eligible & ~early.rows) or not np.array_equal(early.rows, late.rows):
        raise ArithmeticError("Inconsistent populations")
    if not np.array_equal(early.baseline, late.baseline) or not np.array_equal(
        early.baseline, panel.early[early.rows][:, bf.COLS]
    ):
        raise ArithmeticError("Inconsistent event definition")
    n = int(eligible.sum())
    if n < hs.MIN_PANEL:
        return {"n": n, "reason": "insufficient complete panels"}
    z = (panel.y[eligible][:, bf.COLS] > panel.early[eligible][:, bf.COLS]).astype(int)
    rows = eligible[early.rows]
    inputs = [
        {k: v[rows] for k, v in bank.frequencies.items()} for bank in (early, late)
    ]
    scores, target = directions(*inputs, z, repeats)
    display = budget(target, early.variance[rows], late.variance[rows], repeats)
    for clock, bank in (("early", early), ("late", late)):
        np.testing.assert_allclose(
            bank.variance[rows, 0, 0] + target[clock],
            abs(bank.frequencies["uniform"][rows] - z).mean(1),
            atol=1e-12,
            rtol=0,
        )
    return {"n": n, "selection": scores, "budget": display}


def evaluate(lock, banks, truth, *, repeats=scoring.REPEATS):
    result = {}
    for site, methods in banks.items():
        panel, use, _ = truth[site]
        result[site] = {
            scheme: evaluate_site(
                methods[scheme, 6], methods[scheme, 24], panel, use, repeats
            )
            for scheme in bf.SCHEMES
        }
    return {
        "labs": ht.LABS,
        "units": ht.UNITS,
        "forecast": aggregate.digest(lock),
        "bootstrap": {"replicates": repeats, "seed": hs.SEED},
        "cohorts": result,
    }
