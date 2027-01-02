# SPDX-License-Identifier: MIT
"""Predeclared paired comparisons, with stays as the resampling units."""

from __future__ import annotations

import numpy as np

import held_profiles as hp
import held_time as ht
import paired_display
import scoring

SEED = 409612
MIN_PANEL = 100
MIN_LAB = 100
MIN_CELL = 50


def contrasts(values, pairs, repeats):
    """Resample rows once for all compared vectors. Values are stay by metric."""
    n = len(next(iter(values.values())))
    rows = np.stack([values[a] - values[b] for a, b in pairs], axis=1)
    cloud = np.concatenate(
        [
            w @ rows.reshape(n, -1) / n
            for w in scoring.boot(n, seed=SEED, repeats=repeats)
        ]
    )
    bounds = scoring.ci(cloud).reshape((2,) + rows.shape[1:])
    return {
        f"{a}-{b}": {"difference": rows[:, j].mean(axis=0), "ci95": bounds[:, j]}
        for j, (a, b) in enumerate(pairs)
    }


def direction(forecasts, truth, width, *, repeats):
    """First evaluate each language, then average its two losses with the other."""
    z = truth[:, :width]
    scores = {}
    for key, p in forecasts.items():
        prob = p[:, :width]
        brier = (prob - z) ** 2
        mismatch = np.abs(prob - z)
        if not np.allclose(brier + prob * (1 - prob), mismatch, atol=1e-12, rtol=0):
            raise ArithmeticError("Invalid probability or decomposition")
        scores[key] = np.stack([mismatch, brier], axis=-1)
    scores["balanced"] = (scores["en_mean"] + scores["ko_mean"]) / 2
    scores["fixed"] = (scores["en"] + scores["ko"]) / 2
    pooled = {k: v.mean(1) for k, v in scores.items()}
    pairs = [(k, "uniform") for k in pooled if k != "uniform"] + [
        ("projection", "direct")
    ]
    paired = contrasts(pooled, pairs, repeats)
    lo, hi = paired["balanced-uniform"]["ci95"]
    return {
        "n": len(truth),
        "tests": ht.LABS[:width],
        "columns": ["mismatch", "brier"],
        "observed_rise": z.mean(0),
        "estimates": {k: v[:, :width].mean(0) for k, v in forecasts.items()},
        "by_assay": {k: v.mean(0) for k, v in scores.items()},
        "scores": {k: v.mean(0) for k, v in pooled.items()},
        "paired": paired,
        "mismatch_upper_below_zero": bool(hi[0] < 0),
        "brier_lower_above_zero": bool(lo[1] > 0),
        "both_conditions": bool(hi[0] < 0 and lo[1] > 0),
    }


def constraint(raw, law, p, z):
    """Evaluate how often matching the calibrated marginals needs new patterns."""
    if np.any(law[raw <= 0]) or np.any(law < 0) or np.any(abs(law.sum(1) - 1) > 1e-9):
        raise ArithmeticError("Invalid projection weights")
    q = law @ hp.PATTERNS
    cost = ((q - p) ** 2).mean(1)
    score_change = ((q - z) ** 2 - (p - z) ** 2).mean(1)
    seen = raw[np.arange(len(p)), z.astype(int) @ hp.BITS] > 0
    if np.any(score_change[seen] + cost[seen] > 1e-9):
        raise ArithmeticError("Violation of the projection bound")
    active = (law > 1e-12).sum(1)
    if active.max() > ht.D + 1:
        raise ArithmeticError("Too many vertices")
    return {
        "missing_truth": int((~seen).sum()),
        "changed": int((np.abs(q - p).max(1) > 1e-8).sum()),
        "active_mean": active.mean(),
        "active_max": int(active.max()),
        "mean_unique": (raw > 0).sum(1).mean(),
        "mean_cost": cost.mean(),
        "mean_brier_change": score_change.mean(),
        "subsets": {
            name: {
                "n": int(m.sum()),
                "mean_cost": cost[m].mean(),
                "mean_brier_change": score_change[m].mean(),
            }
            for name, m in (("represented", seen), ("unrepresented", ~seen))
            if m.sum() >= MIN_CELL
        },
    }


def complete(banks, points, mask, y, *, repeats):
    rows = mask.all(1)
    if rows.sum() < MIN_PANEL:
        return {"replication": "insufficient complete panels"}
    if np.any(rows & ~banks.recipients):
        raise ValueError("Missing first-day bank for an eligible panel")
    take = rows[banks.recipients]
    z = (y[rows] > points.last[rows]).astype(int)
    probabilities = {name: q[take] for name, q in banks.frequencies().items()}
    probabilities["direct"] = points.rise[rows]
    six = direction(probabilities, z, ht.D, repeats=repeats)
    five = direction(probabilities, z, ht.D - 1, repeats=repeats)
    support = constraint(
        banks.laws["uniform"][take],
        banks.laws["projection"][take],
        points.rise[rows],
        z,
    )
    screens = paired_display.summarize(
        hp.PATTERNS[banks.codes[take]], z, repeats=repeats
    )
    return {
        "replication": "both conditions met"
        if six["both_conditions"]
        else "criterion not met",
        "primary": six,
        "omit_platelets": five,
        "support": support,
        "two_slots": screens,
    }


def glucose_scores(points, truth, cuts, mask, *, repeats):
    """Quartiles are learned on A. Errors always use prediction minus measurement."""
    files = [
        points.last[:, ht.GLUCOSE],
        points.median[:, ht.GLUCOSE],
        points.glucose_mean,
    ]
    estimates = np.stack(files, axis=1)[mask]
    err = estimates - truth[mask, None]
    bins = np.searchsorted(cuts, estimates[:, 0], side="left")
    names = ("last", "absolute", "squared")
    parts = np.stack((err, abs(err), err**2), axis=-1)

    def summarize(values):
        means = values.mean(0)
        means[:, 2] = np.sqrt(means[:, 2])
        return dict(zip(names, means, strict=True))

    n = len(err)
    results = {
        "n": n,
        "columns": ["bias", "mae", "rmse"],
        "cuts": cuts,
        "all": summarize(parts),
        "quartiles": {
            str(k + 1): {
                "n": int((bins == k).sum()),
                "scores": summarize(parts[bins == k]),
            }
            for k in range(4)
            if (bins == k).sum() >= MIN_CELL
        },
    }
    results["omitted_quartiles"] = 4 - len(results["quartiles"])
    reps = np.concatenate(
        [
            w @ parts.reshape(n, -1) / n
            for w in scoring.boot(n, seed=SEED, repeats=repeats)
        ]
    )
    reps = reps.reshape(repeats, len(names), 3)
    reps[:, :, 2] = np.sqrt(reps[:, :, 2])
    results["ci95"] = {name: scoring.ci(reps[:, j]) for j, name in enumerate(names)}
    results["squared_minus_absolute"] = {
        "difference": results["all"]["squared"] - results["all"]["absolute"],
        "ci95": scoring.ci(reps[:, 2] - reps[:, 1]),
    }
    return results


def numerical(points, y, scales, cuts, mask, *, repeats):
    """Compute each assay on its own repeats. Suppress small assays and groups."""
    n = mask.sum(0)
    out = {"n": n, "scales": scales, "assays": {}}
    for j, key in enumerate(ht.LABS):
        if n[j] < MIN_LAB:
            continue
        errors = (
            np.stack((points.last[:, j], points.median[:, j]), axis=1)[mask[:, j]]
            - y[mask[:, j], j, None]
        )
        mae = abs(errors).mean(0)
        out["assays"][key] = {
            "methods": ["last", "absolute"],
            "bias": errors.mean(0),
            "mae": mae,
            "scaled": mae / scales[j],
            "rmse": np.sqrt(np.mean(errors**2, axis=0)),
        }
    if n[ht.GLUCOSE] >= MIN_LAB:
        out["glucose"] = glucose_scores(
            points, y[:, ht.GLUCOSE], cuts, mask[:, ht.GLUCOSE], repeats=repeats
        )
    for width in (ht.D, ht.D - 1):
        if np.any(n[:width] < MIN_LAB):
            continue
        out[f"mean_scaled_{width}"] = np.mean(
            [out["assays"][name]["scaled"] for name in ht.LABS[:width]], axis=0
        )
    return out


def evaluate(model, points, banks, x, clock, y, *, repeats=scoring.REPEATS):
    """Only adults with 48 consecutive hourly bins contribute any loss."""
    if len(clock) != len(points.last) or y.shape != points.last.shape:
        raise ValueError("Different first and second day populations")
    adult = x[:, 0] >= 18
    keep = adult & (clock == "ok")
    mask = keep[:, None] & scoring.observed_mask(points.last, y)
    return {
        "labs": ht.LABS,
        "units": ht.UNITS,
        "day_two": ht.counts(clock),
        "adult_among_forecasts": int(adult.sum()),
        "adults_with_both_days": int(keep.sum()),
        "any_repeat": int(mask.any(1).sum()),
        "complete_repeats": int(mask.all(1).sum()),
        "bootstrap": {"seed": SEED, "replicates": repeats},
        "points": numerical(points, y, model.scales, model.cuts, mask, repeats=repeats),
        **complete(banks, points, mask, y, repeats=repeats),
    }
