# SPDX-License-Identifier: MIT
"""Survey domain summaries with linearization at the original design units."""

from __future__ import annotations

import numpy as np
from scipy.stats import t

CATEGORIES = {
    1: "Mexican American",
    2: "Other Hispanic",
    3: "Non-Hispanic White",
    4: "Non-Hispanic Black",
    6: "Non-Hispanic Asian",
    7: "Other race including multiracial",
}
METHODS = ("fasting", "body", "a1c")
METRICS = ("mae", "bias", "coverage", "width", "interval_score")
CONTRASTS = ("body-fasting", "a1c-body", "a1c-fasting")


def domains(x, sex, category):
    fasting, age, bmi, _ = x.T
    ages = {
        "age_20_44": age < 45,
        "age_45_64": (age >= 45) & (age < 65),
        "age_65_79": age >= 65,
    }
    sexes = {"male": sex == 1, "female": sex == 2}
    return {
        "all": np.ones(len(x), bool),
        **ages,
        **sexes,
        **{
            f"{k}_{j}": rows & which
            for k, rows in ages.items()
            for j, which in sexes.items()
        },
        "bmi_lt25": bmi < 25,
        "bmi_25_30": (25 <= bmi) & (bmi < 30),
        "bmi_ge30": bmi >= 30,
        "glucose_lt100": fasting < 100,
        "glucose_ge100": fasting >= 100,
        **{f"ridreth3_{code}": category == code for code in CATEGORIES},
    }


def weighted(values, w, cluster, frame):
    """Ratio estimate and interval. Empty survey PSUs have zero influence."""
    x = np.asarray(values, float)
    w = np.asarray(w, float)
    if (
        x.ndim != 2
        or len(x) != len(w)
        or not np.all(np.isfinite(x))
        or not np.all(np.isfinite(w) & (w > 0))
    ):
        raise ValueError("Invalid survey observations")
    w = w / w.sum()
    est = w @ x
    z = w[:, None] * (x - est)
    return interval(est, z, cluster, frame)


def gap(values, w, cluster, frame, rows):
    """A subgroup and full population overlap. Subtract the influence functions."""
    a = np.where(rows, w, 0.0)
    if a.sum() <= 0:
        raise ValueError("Empty domain")
    group, pooled = a / a.sum(), w / w.sum()
    local, mean = group @ values, pooled @ values
    z = group[:, None] * (values - local) - pooled[:, None] * (values - mean)
    return interval(local - mean, z, cluster, frame)


def interval(est, z, cluster, frame):
    units, index = np.unique(np.asarray(frame), axis=0, return_inverse=True)
    if len(units) != len(index):
        raise ValueError("Repeated design unit")
    key = {tuple(u): i for i, u in enumerate(units)}
    scores = np.zeros((len(units), z.shape[1]))
    np.add.at(scores, [key[tuple(u)] for u in cluster], z)
    var = np.zeros_like(est)
    df = 0
    for s in np.unique(units[:, 0]):
        psu = scores[units[:, 0] == s]
        if len(psu) < 2:
            raise ValueError("Singleton stratum")
        var += len(psu) * psu.var(axis=0, ddof=1)
        df += len(psu) - 1
    margin = t.ppf(0.975, df) * np.sqrt(var)
    return est, np.array([est - margin, est + margin]), df


def measures(pred, y):
    """One observation-level vector per method, then the paired absolute errors."""
    outputs = []
    for k in METHODS:
        lo, p, hi = pred[k].T
        if np.any((lo > p) | (p > hi)):
            raise ValueError("Crossed interval")
        err = p - y
        outside = (lo - y).clip(min=0) + (y - hi).clip(min=0)
        outputs.append(
            np.column_stack(
                (abs(err), err, outside == 0, hi - lo, hi - lo + 10 * outside)
            )
        )
    a, b, c = (row[:, 0] for row in outputs)
    return np.column_stack([*outputs, b - a, c - b, c - a])


def summarize(values, w, units, frame, rows):
    weights = w[rows]
    n = len(weights)
    if n < 50:
        return {"omitted": "fewer than 50 observations"}
    size = weights.sum() ** 2 / (weights @ weights)
    if size < 30:
        return {"omitted": "Kish effective size below 30"}
    selected = units[rows]
    support = len(np.unique(selected[:, 0]))
    est, bounds, df = weighted(values[rows], weights, selected, frame)
    m = len(METRICS) * len(METHODS)
    return {
        "n": n,
        "kish": size,
        "strata": support,
        "few_strata": support < 8,
        "psus": len(np.unique(selected, axis=0)),
        "df": df,
        "metrics": est[:m].reshape(len(METHODS), -1),
        "metric_ci95": bounds[:, :m].reshape(2, len(METHODS), -1),
        "paired_mae": est[m:],
        "paired_mae_ci95": bounds[:, m:],
    }
