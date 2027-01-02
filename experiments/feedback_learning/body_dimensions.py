# SPDX-License-Identifier: MIT
"""Can measured body dimensions reduce held-period prediction errors?"""

from __future__ import annotations

import numpy as np

import survey_design as design

MODELS = (
    "base",
    "sex",
    "height",
    "sex_height",
    "waist",
    "sex_waist",
    "height_waist",
    "full",
)
# Bits 1, 2 and 4 correspond to sex, height and waist.
COMPARISONS = ((1, 0), (2, 0), (4, 0), (6, 0), (7, 1), (7, 6), (7, 0))
PAIRS = tuple(MODELS[j] + "-" + MODELS[k] for j, k in COMPARISONS)


def transform(data):
    z = np.clip((data[:, :4] - [100, 50, 27, 5.5]) / [15, 15, 6, 0.6], -5, 5)
    sex = (data[:, 8] == 1).astype(float)
    h = (data[:, 10] - 170) / 10
    waist = (data[:, 11] - 95) / 15
    return np.column_stack((np.ones(len(data)), z, z * z, sex, h, waist))


def training(data, cycle, rolling):
    """Only previously released test periods can augment training."""
    if cycle not in ("G", "H", "I"):
        raise ValueError("Unexpected test cycle")
    keys = "EFGHI"[: "EFGHI".index(cycle)] if rolling else "EF"
    parts = [data[k] for k in keys]
    w = np.concatenate([part[:, 5] / part[:, 5].sum() / len(keys) for part in parts])
    pooled = np.vstack(parts)
    return keys, transform(pooled), pooled[:, 4], w


def predict(fit, test):
    _, x, y, w = fit
    all_x = transform(test)
    out = []
    for k in range(len(MODELS)):
        keep = np.r_[np.ones(9, bool), (k & np.array([1, 2, 4])) != 0]
        a = x[:, keep]
        penalty = np.eye(a.shape[1]) * 0.002
        penalty[0, 0] = 0
        left = a.T * w
        beta = np.linalg.solve(left @ a + penalty, left @ y)
        out.append(np.maximum(0, all_x[:, keep] @ beta))
    return np.column_stack(out)


def effects(err):
    err = np.asarray(err, float)
    n, k = err.shape
    if k != len(MODELS) or not n or not np.isfinite(err).all():
        raise ValueError("Unexpected error array")
    out = [err, abs(err), err**2]
    for values in (err, abs(err)):
        out.append(
            np.column_stack([values[:, j] - values[:, k] for j, k in COMPARISONS])
        )
    return np.column_stack(out)


def study(data, prediction, frame, previous=None):
    x = data[:, :4]
    units = data[:, 6:8]
    w = data[:, 5]
    categories = data[:, 9]
    masks = design.domains(x, data[:, 8], categories)
    err = prediction - data[:, 4, None]
    metrics = effects(err)
    k = len(MODELS)
    p = len(COMPARISONS)
    if previous is not None:
        prior = previous - data[:, 4, None]
        metrics = np.column_stack((metrics, err - prior, abs(err) - abs(prior)))
    results = {}
    for key, m in masks.items():
        if not (
            key in ("all", "male", "female")
            or key.startswith(("age_", "ridreth3_", "bmi_"))
        ):
            continue
        if key.endswith(("male", "female")) and key not in ("male", "female"):
            continue
        if m.sum() < 50 or w[m].sum() ** 2 / (w[m] @ w[m]) < 30:
            results[key] = {"omitted": True}
            continue
        estimate, ci, df = design.weighted(metrics[m], w[m], units[m], frame)
        gap, limits, _ = design.gap(
            np.column_stack((err[:, -1], err[:, -1] - err[:, 0])), w, units, frame, m
        )
        result = {
            "n": m.sum(),
            "df": df,
            "kish": w[m].sum() ** 2 / (w[m] @ w[m]),
            "strata": len(np.unique(units[m, 0])),
            "psus": len(np.unique(units[m], axis=0)),
            "bias": estimate[:k],
            "bias_ci95": ci[:, :k],
            "mae": estimate[k : 2 * k],
            "rmse": np.sqrt(estimate[2 * k : 3 * k]),
            "bias_change": estimate[3 * k : 3 * k + p],
            "bias_change_ci95": ci[:, 3 * k : 3 * k + p],
            "mae_change": estimate[3 * k + p : 3 * k + 2 * p],
            "mae_change_ci95": ci[:, 3 * k + p : 3 * k + 2 * p],
            "gap": gap,
            "gap_ci95": limits,
        }
        if previous is not None:
            result.update(
                {
                    "extra_bias": estimate[-2 * k : -k],
                    "extra_bias_ci95": ci[:, -2 * k : -k],
                    "extra_mae": estimate[-k:],
                    "extra_mae_ci95": ci[:, -k:],
                }
            )
        results[key] = result
    return results
