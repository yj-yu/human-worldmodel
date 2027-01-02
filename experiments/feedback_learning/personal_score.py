# SPDX-License-Identifier: MIT
"""Evaluate evolving histories on identical stays and identical outcome windows."""

from __future__ import annotations

import numpy as np

import aggregate
import personal_fit as fit
import personal_swap as swap
import personal_time as pt
import scoring

LATE = "learned_24"
EARLY = "learned_6"
AGE_NAMES = ("18_44", "45_64", "65_plus")


def group_rows(x, ethnicity):
    age = x[:, 0, 0]
    code = x[:, 0, 1]
    glucose = pt.level(x[:, 0])[:, pt.TESTS.index("Glucose")]
    creat = pt.level(x[:, 0])[:, pt.TESTS.index("Creatinine")]
    ages = {
        f"age_{name}": (age >= lo) & (age < hi)
        for name, (lo, hi) in zip(AGE_NAMES, swap.AGES, strict=True)
    }
    sexes = {"female": code == 0, "male": code == 1}
    groups = {
        **ages,
        **sexes,
        **{k + "_" + g: a & b for k, a in ages.items() for g, b in sexes.items()},
        "glucose_lt100": glucose < 100,
        "glucose_100_139": (glucose >= 100) & (glucose < 140),
        "glucose_ge140": glucose >= 140,
        "creatinine_lt1": creat < 1,
        "creatinine_ge1": creat >= 1,
    }
    if ethnicity is not None:
        # Use the categories as recorded. Never impute missing labels.
        for label in sorted(set(ethnicity)):
            groups["source_" + (label or "missing")] = ethnicity == label
    return groups


def value(x, mask):
    """Average first over eligible stays in each test, then equally over tests."""
    return np.where(mask, x, 0).sum(axis=-2) / mask.sum(0)


def changes(errors, mask, s, *, repeats=scoring.REPEATS):
    """Contrasts of scaled absolute errors, using paired row resampling."""
    active = mask.any(1)
    selected = mask[active]
    n = len(selected)
    d = np.stack([v[active] / s for v in errors.values()], axis=1)
    values = np.where(selected[:, None, :], d, 0)
    if not np.isfinite(values).all():
        raise ValueError("Nonfinite error")
    base = values.sum(0) / selected.sum(0)
    cloud = []
    for w in scoring.boot(n, seed=swap.SEED, repeats=repeats):
        count = w @ selected
        if (count == 0).any():
            raise ValueError("No repeats in a bootstrap draw")
        cloud.append(
            (w @ values.reshape(n, -1)).reshape(len(w), len(errors), pt.D)
            / count[:, None, :]
        )
    reps = np.concatenate(cloud)
    return {
        k: {
            "difference": base[j].mean(),
            "ci95": scoring.ci(reps[:, j].mean(1)),
            "by_lab": base[j] * s,
            "by_lab_ci95": scoring.ci(reps[:, j]) * s,
        }
        for j, k in enumerate(errors)
    }


def uncertainty(err, radius):
    distance = abs(err) - radius
    return {
        "coverage": (distance <= 0).astype(float),
        "width": 2 * radius + np.zeros_like(err),
        "score": 2 * radius + 20 * distance.clip(min=0),
    }


def bands(err, radius, mask, s):
    stats = uncertainty(err, radius)
    info = {k: value(v, mask) for k, v in stats.items()}
    for k, v in stats.items():
        avg = value(v if k == "coverage" else v / s, mask).mean(axis=-1)
        info["mean_" + k] = avg
    return info


def common(panel, mask, pred, lock, *, repeats):
    s = lock["scales"]
    scores = {}
    errors = {}
    for k, q in pred.point.items():
        e = q - panel.y
        if not np.isfinite(e[mask]).all():
            raise ArithmeticError("Missing predictions")
        errors[k] = abs(e)
        mae = value(abs(e), mask)
        scores[k] = {"mae": mae, "bias": value(e, mask), "loss": (mae / s).mean()}
    differences = {
        a + "-" + b: errors[a] - errors[b]
        for a, b in (
            (LATE, EARLY),
            ("learned_12", EARLY),
            ("learned_18", "learned_12"),
            (LATE, "learned_18"),
            ("step_24", "last_24"),
            ("step_24", "last_6"),
            (LATE, "last_24"),
            (LATE, "step_24"),
            (LATE, "history"),
            ("both", "pooled"),
            (EARLY, "both"),
        )
    }
    intervals = {}
    for h in pt.HOURS:
        label = f"learned_{h}"
        fixed = lock["clocks"][str(h)]["constant"]
        e = pred.point[label] - panel.y
        local = pred.adaptive[h]
        intervals[str(h)] = {
            "constant": bands(e, fixed, mask, s),
            "adaptive": bands(e, local, mask, s),
        }
        differences[f"interval_{h}"] = (
            uncertainty(e, local)["score"] - uncertainty(e, fixed)["score"]
        )
    return {
        "scores": scores,
        "intervals": intervals,
        "paired": changes(differences, mask, s, repeats=repeats),
    }


def group(panel, rows, pred, s, *, repeats):
    mask = rows[:, None] & panel.mask
    n = mask.sum(0)
    eligible = n >= swap.MINIMUM
    if not eligible.any():
        return {"omitted": "no test with 50 repeats"}
    lab = {}
    start = pred.point[EARLY] - panel.y
    end = pred.point[LATE] - panel.y
    intervals = uncertainty(end, pred.adaptive[24])
    diffs = abs(end) - abs(start)
    for j in np.flatnonzero(eligible):
        m = mask[:, j]
        lab[pt.TESTS[j]] = {
            "n": n[j],
            "mae": [abs(start[m, j]).mean(), abs(end[m, j]).mean()],
            "bias": [start[m, j].mean(), end[m, j].mean()],
            **{k: v[m, j].mean() for k, v in intervals.items()},
        }
    out = {"by_test": lab}
    if eligible.all():
        avg = changes({"late-early": diffs}, mask, s, repeats=repeats)["late-early"]
        out["summary"] = {
            "any": mask.any(1).sum(),
            "loss": [(value(abs(err), mask) / s).mean() for err in (start, end)],
            "change": avg["difference"],
            "ci95": avg["ci95"],
            **{
                k: value(v if k == "coverage" else v / s, mask).mean()
                for k, v in intervals.items()
            },
        }
    return out


def learning(panel, pred, mask, s):
    err = pred.learning - panel.y
    if not np.isfinite(err[:, :, mask]).all():
        raise ArithmeticError("Missing training size estimates")
    loss = (value(abs(err), mask) / s).mean(-1)
    # For fixed test stays, assess the variability of their forecasts across training subsets.
    variability = value(pred.learning.std(axis=0, ddof=1), mask)
    return {
        "sizes": fit.SIZES,
        "trials": fit.PATHS,
        "loss": loss,
        "mean": loss.mean(0),
        "sd": loss.std(0, ddof=1),
        "forecast_sd": variability,
        "mean_scaled_sd": (variability / s).mean(-1),
    }


def stress(panel, pred, mask, s):
    out = {}
    for name, data in pred.stress.items():
        center, width = data[:, 0], data[:, 1]
        err = center - panel.y
        if not np.isfinite(err[:, mask]).all() or np.any(~np.isfinite(width[:, mask])):
            raise ArithmeticError("Missing noisy forecast")
        metrics = bands(err, width, mask, s)
        out[name] = {
            "replicates": len(center),
            "loss": (value(abs(err), mask) / s).mean(axis=1),
            **{key: metrics["mean_" + key] for key in ("coverage", "score", "width")},
        }
    return out


def evaluate(panel, use, ethnicity, pred, lock, *, repeats=scoring.REPEATS):
    mask = panel.mask & use[:, None]
    if np.any(mask.sum(0) < swap.MINIMUM):
        raise ValueError("Insufficient repeats in cohort")
    s = lock["scales"]
    result = common(panel, mask, pred, lock, repeats=repeats)
    new = np.zeros_like(mask)
    updates = []
    for h in fit.STEPS:
        new |= pt.changed(panel.x, h)
        updates.append((mask & new).sum(0))
    result.update(
        {
            "n": use.sum(),
            "any": mask.any(1).sum(),
            "by_test": mask.sum(0),
            "with_a_new_reading": np.array(updates),
            "learning": learning(panel, pred, mask, s),
            "perturbation": stress(panel, pred, mask, s),
            "control": swap.matched(panel, use, pred.point, s, repeats=repeats),
            "groups": {
                k: group(panel, use & v, pred, s, repeats=repeats)
                for k, v in group_rows(panel.x, ethnicity).items()
            },
        }
    )
    return result


def run(lock, predictions, truth):
    return {
        "labs": pt.TESTS,
        "units": pt.UNITS,
        "forecast": aggregate.digest(lock),
        "bootstrap": {"seed": swap.SEED, "replicates": scoring.REPEATS},
        "scales": lock["scales"],
        "weights": lock["weights"],
        "cohorts": {
            site: evaluate(*truth[site], p, lock) for site, p in predictions.items()
        },
    }
