# SPDX-License-Identifier: MIT
"""Paired errors for changes from the last result, with whole-stay uncertainty."""

from __future__ import annotations

import numpy as np

import change_fit as fit
from change_forecast import SMALL

REPEATS = 4000


def bootstrap(diffs, mask, repeats):
    """One sampling unit contributes all observed tests with their original masks."""
    n, d, k = diffs.shape
    if len(mask) != n or mask.shape[1] != d or not mask.any(1).all():
        raise ValueError("Only include observed stays")
    rng = np.random.Generator(np.random.PCG64(381626))
    out = np.empty((repeats, k))
    rows = np.column_stack((mask, np.where(mask[:, :, None], diffs, 0).reshape(n, -1)))
    for first in range(0, repeats, 64):
        width = min(64, repeats - first)
        draw = rng.integers(n, size=(width, n))
        counts = np.zeros((width, n))
        np.add.at(counts, (np.arange(width)[:, None], draw), 1)
        sums = counts @ rows
        if (sums[:, :d] == 0).any():
            raise ValueError("Missing assay in paired resample")
        out[first : first + width] = (
            sums[:, d:].reshape(width, d, k) / sums[:, :d, None]
        ).mean(1)
    return out


def simultaneous(diffs, mask, point, repeats):
    """Scale the largest centered difference across the seven comparisons."""
    values = bootstrap(diffs, mask, repeats)
    sd = values.std(0, ddof=1)
    active = (np.ptp(values, axis=0) > 0) & (sd > 0)
    width = np.zeros_like(sd)
    if active.any():
        largest = np.max(abs(values[:, active] - point[active]) / sd[active], axis=1)
        width[active] = np.quantile(largest, 0.95) * sd[active]
    return np.column_stack((point - width, point + width))


def estimates(pred, truth, mask, scales, *, intervals, repeats):
    n = pred.shape[0]
    if pred.shape[1:] != (*truth.shape, len(fit.METHODS)) or n < 1:
        raise ValueError("Wrong forecast shape")
    if not np.isfinite(pred[:, mask]).all() or np.any(pred[:, mask] < 0):
        raise ValueError("Missing prediction")
    # An assay contributes equally to the final score regardless of repeat count.
    errors = np.where(mask[None, :, :, None], abs(pred - truth[None, :, :, None]), 0)
    means = errors.sum(1) / mask.sum(0)[:, None]
    by_path = (means / scales[:, None]).mean(1)
    losses = by_path.mean(0)
    contrast = by_path[:, -1:] - by_path[:, :-1]
    point = contrast.mean(0)
    per_lab = means.mean(0)
    methods = {}
    for j, name in enumerate(fit.METHODS):
        methods[name] = {
            "loss": losses[j],
            "path_range": [by_path[:, j].min(), by_path[:, j].max()],
            "mae": per_lab[:, j],
        }
    if intervals:
        avg = errors.mean(axis=0)
        diffs = (avg[:, :, -1:] - avg[:, :, :-1]) / scales[:, None]
        ci = simultaneous(diffs, mask, point, repeats)
    comparisons = {}
    for j, name in enumerate(fit.METHODS[:-1]):
        comparisons[name] = {
            "difference": point[j],
            "path_range": [contrast[:, j].min(), contrast[:, j].max()],
            "lower": (contrast[:, j] < 0).sum(),
            "tied": (contrast[:, j] == 0).sum(),
        }
        if intervals:
            comparisons[name]["simultaneous95"] = ci[j]
    return {"paths": n, "scores": methods, "proposal_minus": comparisons}


def comparison(predictions, y, mask, scales, *, repeats=REPEATS):
    """Average losses, never forecasts, across overlapping training draws."""
    if mask.shape != y.shape or not np.isfinite(y[mask]).all():
        raise ValueError("Check follow-up")
    if scales.shape != (y.shape[1],) or not np.all(np.isfinite(scales) & (scales > 0)):
        raise ValueError("Invalid reporting scales")
    use = mask.any(axis=1)
    counts = mask.sum(0)
    out = {"n": use.sum(), "counts": counts, "eligible": counts.min() >= 100}
    if not out["eligible"]:
        return out
    result = {}
    for size, draws in predictions.items():
        result[str(size)] = estimates(
            draws[:, use],
            y[use],
            mask[use],
            scales,
            intervals=size in (SMALL, max(predictions)),
            repeats=repeats,
        )
    out["budgets"] = result
    short = result[str(SMALL)]["proposal_minus"]
    out["lower_than_direct_at_250"] = all(
        short[name]["simultaneous95"][1] < 0 for name in fit.DIRECT
    )
    return out
