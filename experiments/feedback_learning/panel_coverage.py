# SPDX-License-Identifier: MIT
"""Compare widths and simultaneous coverage using only source calibration errors."""

from __future__ import annotations

import numpy as np


def upper(values, factor=1):
    """Upper ceil((n+1)(1-1/(10*factor))) score, without interpolation."""
    n = len(values)
    denom = 10 * factor
    rank = ((n + 1) * (denom - 1) + denom - 1) // denom
    if rank > n or not np.isfinite(values).all():
        raise ValueError("Insufficient finite calibration errors")
    return rank, np.partition(values, rank - 1, axis=0)[rank - 1]


def fit(prediction, observed, scales):
    """Fit radii without accepting any evaluation outcomes."""
    if prediction.shape != observed.shape or observed.ndim != 2:
        raise ValueError("Mismatched calibration arrays")
    if (
        scales.shape != (observed.shape[1],)
        or not np.isfinite(scales).all()
        or np.min(scales) <= 0
    ):
        raise ValueError("Invalid training scales")
    error = np.abs(prediction - observed)
    if np.isinf(error).any():
        raise ValueError("Infinite calibration error")
    keep = np.isfinite(error)
    both = error[keep.all(1)]
    all_ranks, all_radii = zip(
        *(upper(col[np.isfinite(col)]) for col in error.T), strict=True
    )
    k, r = upper(both)
    b, bon = upper(both, both.shape[1])
    m, multiplier = upper((both / scales).max(1))
    return {
        "eligible": {
            "n": keep.sum(0),
            "rank": np.asarray(all_ranks),
            "radius": np.asarray(all_radii),
        },
        "complete": {"n": len(both), "rank": k, "radius": r},
        "bonferroni": {"n": len(both), "rank": b, "radius": bon},
        "maximum": {
            "n": len(both),
            "rank": m,
            "radius": multiplier * scales,
            "multiplier": multiplier,
        },
    }


def evaluate(calibration, prediction, observed, scales):
    """The caller supplies only complete repeat panels, common to all methods."""
    if prediction.shape != observed.shape or prediction.ndim != 2 or len(observed) == 0:
        raise ValueError("Expected complete panels")
    error = np.abs(prediction - observed)
    if not np.isfinite(error).all():
        raise ValueError("Incomplete evaluation panel")
    result = {}
    for name, item in calibration.items():
        r = item["radius"]
        hit = error <= r
        result[name] = {
            **item,
            "width": 2 * r,
            "mean_scaled_width": float(np.mean(2 * r / scales)),
            "hits": hit.sum(0),
            "coverage": hit.mean(0),
            "joint_hits": int(hit.all(1).sum()),
            "joint_coverage": float(hit.all(1).mean()),
        }
    return result
