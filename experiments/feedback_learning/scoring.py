# SPDX-License-Identifier: MIT
"""Evaluation with frozen models and shared resampling of stays, not lab rows."""

from __future__ import annotations

import numpy as np

import development
import training

SEED = 7117241
REPEATS = 4000


def observed_mask(last, y):
    if last.shape != y.shape or np.isinf(y).any():
        raise ValueError("Bad outcome panel")
    return np.isfinite(last) & np.isfinite(y)


def radii(last, forecast, y):
    ok = observed_mask(last, y)
    counts = ok.sum(0)
    if not np.isfinite(forecast[ok]).all():
        raise ValueError("Missing point forecast")
    # Compute ceil(9(n+1)/10) in integer arithmetic, including exact multiples.
    rank = (9 * (counts + 1) + 9) // 10
    if np.any(rank > counts):
        raise ValueError("Insufficient calibration rows")
    scores = np.abs(y - forecast)
    width = np.array(
        [
            np.partition(scores[m, j], k - 1)[k - 1]
            for j, (m, k) in enumerate(zip(ok.T, rank, strict=True))
        ]
    )
    return {"calibration_n": counts, "rank": rank, "radius": width}


def coverage(last, prediction, y, calibration):
    ok = observed_mask(last, y)
    if not np.isfinite(prediction[ok]).all():
        raise ValueError("Missing point forecast")
    r = calibration["radius"]
    # Compare scores directly, avoiding asymmetric floating-point endpoints.
    inside = ok & (np.abs(y - prediction) <= r)
    complete = ok.all(1)
    return {
        **calibration,
        "width": 2 * r,
        "n": ok.sum(0),
        "hits": inside.sum(0),
        "fraction": inside.sum(0) / ok.sum(0),
        "complete_n": int(complete.sum()),
        "all_covered": int(inside.all(1).sum()),
    }


def group_masks(h):
    age = h.get("Age")
    sex = h.get("Gender")
    unit = h.get("ICUType")
    return {
        "recorded_adult": age >= 18,
        "under65": age < 65,
        "at_least65": age >= 65,
        **{f"sex_{s}": sex == s for s in (0, 1)},
        **{f"icu_{j}": unit == j for j in (1, 2, 3, 4)},
    }


def boot(n, *, seed=SEED, repeats=REPEATS, block=100):
    """One multinomial count per stay per trial. Draw order and block size agree."""
    rng = np.random.Generator(np.random.PCG64(seed))
    for i in range(0, repeats, block):
        size = min(block, repeats - i)
        ix = rng.integers(0, n, size=(size, n))
        key = ix + np.arange(size)[:, None] * n
        yield (
            np.bincount(key.ravel(), minlength=n * size).reshape(size, n).astype(float)
        )


def ci(replicates):
    return np.quantile(replicates, [0.025, 0.975], axis=0, method="linear")


def resample_loss(loss, mask, *, repeats=REPEATS):
    """Input is N x model x lab. Always recompute each lab denominator."""
    n, k, j = loss.shape
    packed = np.where(mask[:, None, :], loss, 0.0).reshape(n, k * j)
    if not np.isfinite(packed).all():
        raise ValueError("Non-finite loss")
    rows = []
    for w in boot(n, repeats=repeats):
        count = w @ mask
        if np.any(count == 0):
            raise ValueError("Bootstrap sample lacks a lab")
        rows.append((w @ packed).reshape(len(w), k, j) / count[:, None, :])
    return np.concatenate(rows)


def paired(a, b, mask, s):
    """Each stay contributes one mean over its own jointly observed fields."""
    diff = np.where(mask, (a - b) / s, 0.0).sum(1)
    number = mask.sum(1)
    select = number > 0
    v = diff[select] / number[select]
    # Ignore last-bit arithmetic differences in the descriptive tie count.
    less = int((v < -1e-12).sum())
    more = int((v > 1e-12).sum())
    counts = np.array([less, len(v) - less - more, more])
    return {
        "eligible": len(v),
        "lower_equal_higher": counts,
        "fractions": counts / len(v),
    }


def contrasts(names, err, mask, s, scores, *, repeats=REPEATS):
    """Only the first two contrasts have a prespecified testing sequence."""
    individual = np.abs(err)
    per_lab = resample_loss(individual / s, mask, repeats=repeats)
    reps = per_lab.mean(2)
    results = {}
    pairs = [
        ("hybrid", name)
        for name in ("last", "learned", "matched", "rule", "boost_change")
    ]
    pairs.extend([("rule", "last"), ("learned", "last"), ("matched", "learned")])
    for a, b in pairs:
        i, j = names.index(a), names.index(b)
        difference = scores[a]["loss"] - scores[b]["loss"]
        results[f"{a}-{b}"] = {
            "difference": difference,
            "ci95": ci(reps[:, i] - reps[:, j]),
            "raw_lab_difference": scores[a]["mae"] - scores[b]["mae"],
            "raw_lab_ci95": ci((per_lab[:, i, :] - per_lab[:, j, :]) * s),
            **paired(individual[:, i, :], individual[:, j, :], mask, s),
        }
    passes = bool(results["hybrid-last"]["ci95"][1] < 0)
    return {
        "paired": results,
        "score_ci95": {a: ci(reps[:, i]) for i, a in enumerate(names)},
        "test_primary_favors_hybrid": passes,
        "additional_rule_test_reached": passes,
        "additional_rule_test_favors_hybrid": passes
        and bool(results["hybrid-learned"]["ci95"][1] < 0),
    }


def evaluate(h, predictions, y, s, calibration, *, repeats=REPEATS):
    last = h.labs()
    mask = observed_mask(last, y)
    names = list(predictions)
    for p in predictions.values():
        if not np.array_equal(np.isfinite(p), np.isfinite(last)) or (p < 0).any():
            raise ValueError("Inconsistent forecast support")
    scores = {a: development.diagnostic(predictions[a], y, mask, s) for a in names}
    err = np.stack([predictions[a] - y for a in names], axis=1)
    core = contrasts(names, err, mask, s, scores, repeats=repeats)
    groups = {}
    for label, rows in {"complete": mask.all(1), **group_masks(h)}.items():
        m = mask & rows[:, None]
        if np.min(m.sum(0)) < 100:
            continue
        groups[label] = {
            "any": int(m.any(1).sum()),
            "lab": m.sum(0),
            "loss": {
                a: float(
                    (
                        np.nanmean(np.where(m, np.abs(err[:, i, :]), np.nan), axis=0)
                        / s
                    ).mean()
                )
                for i, a in enumerate(names)
            },
        }
    return {
        "panel": training.panel(last, y),
        "scales": s,
        "scores": scores,
        "groups": groups,
        "intervals": coverage(last, predictions["hybrid"], y, calibration),
        "resampling": {"repetitions": repeats, "seed": SEED},
        **core,
    }
