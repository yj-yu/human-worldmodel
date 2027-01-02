# SPDX-License-Identifier: MIT
"""Conditional comparisons for 12 participants. Keep the three visits together."""

from __future__ import annotations

import json
from collections import Counter

import numpy as np

import aggregate
import flow_bounds as fb
import flow_fit as ff
import scoring

N_BOOT = 10000
SEED = 481605


def contrast(delta):
    if delta.shape != (12,):
        raise ValueError("One contrast per person")
    distribution = np.concatenate(
        [
            w @ delta / len(delta)
            for w in scoring.boot(len(delta), seed=SEED, repeats=N_BOOT)
        ]
    )
    return {
        "mean": delta.mean(),
        "ci95": scoring.ci(distribution),
        "better": int((delta < -1e-12).sum()),
        "tied": int((abs(delta) <= 1e-12).sum()),
        "worse": int((delta > 1e-12).sum()),
    }


def per_person(x):
    return np.asarray(x).reshape(12, -1).mean(1)


def assess(folds, obs):
    """Original scoring, cross-checked against the earlier published aggregates."""
    published = json.loads(
        (ff.ROOT / "tools/evidence/glucose_transit_results.json").read_text()
    )
    results = {}
    for j, name in enumerate(("rate", "glucose")):
        rows = {}
        ref = published["bath"][name]["scores"]
        for method in ("glucose", "first", "joint", "arm_mean"):
            pred = np.stack([f.comparisons[method][:, j, :] for f, _ in folds])
            err = pred - obs[:, :, j, :]
            rows[method] = {
                "mae": abs(err).mean(),
                "bias": err.mean(),
                "late_mae": abs(err[:, :, ff.LATE]).mean(),
            }
            for field in ("mae", "bias"):
                if abs(rows[method][field] - ref[method][field]) > 1e-6:
                    raise ArithmeticError("Original held-person table changed")
        results[name] = rows
    return results


def range_summary(x):
    return {"min": x.min(), "max": x.max(), "mean": x.mean(), "median": np.median(x)}


def ledger_summary(folds):
    rows = [f for f, _ in folds]
    low, high = [
        np.stack([f.checked[k]["appeared"][:, -1] for f in rows])
        for k in ("low", "high")
    ]
    diff = high - low
    discrepancy = np.max([f.checked["discrepancy"] for f in rows], axis=0)
    if np.any(low > high) or np.any(high > 75):
        raise ArithmeticError("Nonphysical mass")
    return {
        "max_discrepancy_units": ["mg/dL", "g/min", "g"],
        "max_discrepancy": discrepancy,
        "max_discrepancy_in_trillionths": discrepancy * 1e12,
        "low_grams_mean": low.mean(0),
        "high_grams_mean": high.mean(0),
        "width_grams_mean": diff.mean(0),
        "width_grams": range_summary(diff),
        "scale_min": range_summary(np.array([f.box.low for f in rows])),
        "scale_max": range_summary(np.array([f.box.high for f in rows])),
        "grams_by_minute": {
            key: {
                field: np.stack([f.checked[key][field] for f in rows]).mean(0)
                for field in ("glucose", "appeared", "in_transit", "remainder")
            }
            for key in ("low", "high")
        },
    }


def diagnostic(folds, actual):
    """The tolerance oracle sees outcomes. It is never an available forecast."""
    rows = [f for f, _ in folds]
    report = {}
    for name, part in (("all", slice(None)), ("late", ff.LATE)):
        best = []
        nominal = []
        minimum = []
        for f, y in zip(rows, actual, strict=True):
            r = f.rate[:, part]
            c = fb.best_absolute(r, y[:, part], f.box)
            best.append(abs(c[:, None] * r - y[:, part]))
            nominal.append(abs(r - y[:, part]))
            minimum.append(fb.tolerance(r, y[:, part], f.box))
        errors = per_person(best)
        reference = per_person(nominal)
        required = np.stack(minimum)
        report[name] = {
            "best_mae": errors.mean(),
            "reference_mae": reference.mean(),
            "oracle_minus_reference": contrast(errors - reference),
            "required_tolerance": range_summary(required),
            "incompatible_at": [
                int((required > x + 1e-12).sum()) for x in ff.TOLERANCE
            ],
        }
    check = {}
    selected = np.array([ff.Rule(1, "maximum").index(f.rate) for f in rows])
    check["query_counts"] = np.bincount(selected.ravel(), minlength=6)
    check["before_width"] = np.mean([f.box.width for f in rows])
    for eta in ff.TOLERANCE:
        widest = []
        incompatible = 0
        for f, idx, y in zip(rows, selected, actual, strict=True):
            r = f.rate[np.arange(3), idx]
            z = y[np.arange(3), idx]
            width = fb.worst_width(r, eta, f.box)
            np.testing.assert_allclose(
                width, fb.worst_width(f.rate[:, ff.EARLY], eta, f.box).min(1)
            )
            widest.extend(width)
            incompatible += int(
                (fb.tolerance(r[:, None], z[:, None], f.box) > eta + 1e-12).sum()
            )
        check[str(eta)] = {
            "max_width_mean": np.mean(widest),
            "incompatible": incompatible,
        }
    return {**report, "query": check}


def loss_table(f, chosen, y):
    """Fit a subject-specific scale using only one early reading for each visit."""
    r = f.rate
    z = y[:, ff.LATE]

    def loss(c):
        return abs(np.asarray(c).reshape(-1, 1) * r[:, ff.LATE] - z).mean()

    result = {
        "unchanged": loss(1.0),
        "midpoint": loss((f.box.low + f.box.high) / 2),
        "shared": loss(f.shared),
        "all_six": loss(fb.best_absolute(r[:, ff.EARLY], y[:, ff.EARLY], f.box)),
        "hindsight": loss(fb.best_absolute(r[:, ff.LATE], z, f.box)),
    }
    for key in ("first", "joint", "arm_mean"):
        result[key] = abs(f.comparisons[key][:, 0, ff.LATE] - z).mean()
    methods = {
        **chosen,
        "maximum": ff.Rule(1, "maximum"),
        **{time: ff.Rule(1, time) for time in ff.TIMING[1:]},
    }
    stress = {}
    max_g = 0.0
    for name, rule in methods.items():
        query = y[np.arange(3), rule.index(r)] if rule.move else np.zeros(3)
        selected = rule.proposal(f, query)
        result[name] = loss(selected)
        stress[name] = np.array([rule.loss(f, y, sd) for sd in ff.SD])
        if abs(result[name] - stress[name][0]) > 1e-12:
            raise ArithmeticError("Prediction and stress disagree")
        for index, c in enumerate(selected):
            alt = fb.admissible(f.theta, c)
            check = ff.model.evaluate(alt, ff.DESIGN[index : index + 1])[0, :, ff.TIMES]
            max_g = max(max_g, np.max(abs(check[:, 1] - f.plasma[index])))
            np.testing.assert_allclose(check[:, 0], r[index] * c, rtol=0, atol=1e-10)
    if max_g > 1e-8:
        raise ArithmeticError("Changed concentration with a measurement update")
    stress["uniform"] = np.mean([stress[k] for k in ff.TIMING[1:]], axis=0)
    result["uniform"] = stress["uniform"][0]
    if any(
        v < result["hindsight"] - 1e-12
        for k, v in result.items()
        if k not in ("first", "joint", "arm_mean")
    ):
        raise ArithmeticError("Hindsight loss exceeded a feasible loss")
    return result, stress, max_g


def choices(folds):
    result = {}
    for key in ("learned", "guided"):
        rules = [policy[key] for _, policy in folds]
        result[key] = {
            "observations": 3 * sum(int(r.move > 0) for r in rules),
            "selected": dict(
                Counter(
                    f"{r.clock} min, move {r.move:g}"
                    if r.move and r.clock != "maximum"
                    else f"maximum, move {r.move:g}"
                    if r.move
                    else "skip"
                    for r in rules
                )
            ),
        }
    return result


def evaluation(folds, actual):
    values, noise, checks = zip(
        *(
            loss_table(f, selection, y)
            for (f, selection), y in zip(folds, actual, strict=True)
        ),
        strict=True,
    )
    data = {key: np.array([v[key] for v in values]) for key in values[0]}
    return {
        "primary": "learned minus shared",
        "mean_absolute": {k: v.mean() for k, v in data.items()},
        "minus_shared": {
            k: contrast(v - data["shared"]) for k, v in data.items() if k != "shared"
        },
        "minus_arm_mean": {
            k: contrast(data[k] - data["arm_mean"])
            for k in ("learned", "hindsight", "joint")
        },
        "max_glucose_change_in_trillionths": max(checks) * 1e12,
        "noise_sd": ff.SD,
        "stress": {key: np.mean([v[key] for v in noise], axis=0) for key in noise[0]},
        "policies": choices(folds),
    }


def run(lock, folds, obs):
    actual = obs[:, :, 0, :]
    return {
        "labs": lock["labs"],
        "units": lock["units"],
        "forecast": aggregate.digest(lock),
        "bootstrap": {"seed": SEED, "replicates": N_BOOT, "unit": "participant"},
        "reference": assess(folds, obs),
        "ledger": ledger_summary(folds),
        "tolerances": ff.TOLERANCE,
        "bounds": diagnostic(folds, actual),
        "late": evaluation(folds, actual),
    }
