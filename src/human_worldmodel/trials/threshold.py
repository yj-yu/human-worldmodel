"""HbA1c threshold experiments on synthetic adults, without clinical decisions.

Inputs are one row per synthetic draw. All returned rates are fractions.
The distribution for an arm and the association between the two arms'
unobserved outcomes for the same person are distinct assumptions.
"""

from __future__ import annotations

import numpy as np

from . import levels, parallel, response

GRID = 256


def settings(limit, drift, sd):
    limit = response.number(limit, 6, 9, "HbA1c threshold")
    drift = response.number(drift, -1, 1, "background drift")
    sd = response.number(sd, 0, 2, "background SD")
    if 0 < sd < 0.05:
        raise ValueError("Use zero or at least 0.05 pp for background SD")
    return limit, drift, sd


def _array(values):
    try:
        a = np.asarray(values)
    except (TypeError, ValueError):
        raise ValueError("Expected numerical draws") from None
    if a.ndim != 1 or not 0 < len(a) <= 250000 or a.dtype.kind not in "fiu":
        raise ValueError("Expected a vector of numerical draws")
    if not np.all(np.isfinite(a)):
        raise ValueError("Non-finite draw")
    return a.astype(float, copy=False)


def _inputs(baseline, change, weights):
    b, d = map(_array, (baseline, change))
    lo, hi = response.LIMITS["a1c"]
    if not np.all((lo <= b) & (b <= hi)) or len(b) != len(d) or np.max(np.abs(d)) > 64:
        raise ValueError("Unexpected HbA1c or change")
    if weights is None:
        return b, d, np.full(len(b), 1 / len(b))
    w = _array(weights)
    if len(w) != len(b) or np.any(w < 0) or abs(w.sum() - 1) > 1.0e-9:
        raise ValueError("Expected normalized weights")
    keep = w > 0
    return b[keep], d[keep], w[keep] / w[keep].sum()


def _below(end, limit, sd):
    if sd == 0:
        return (end < limit).astype(float)
    v = (limit - end) / sd
    return np.where(v == 0, 0.5, levels.normal(v))


def _strict_product(b, d, w, drift, limit):
    """Integrate over all combinations. Compare sums in the original order.

    Bisection on sorted effects avoids subtracting an almost equal threshold
    first, which would change the status of some exact ties.
    """
    ix = np.argsort(d)
    effects = d[ix]
    cum = np.r_[0, np.cumsum(w[ix])]
    left = np.zeros(len(w), dtype=int)
    right = np.full(len(w), len(w), dtype=int)
    for _ in range(len(w).bit_length()):
        mid = (left + right) // 2
        keep = b + effects[np.minimum(mid, len(w) - 1)] + drift < limit
        left = np.where(keep & (left < right), mid + 1, left)
        right = np.where(keep, right, mid)
    return float(np.clip(w @ cum[left], 0, 1))


def _product(b, d, w, drift, limit, sd):
    if sd == 0:
        return _strict_product(b, d, w, drift, limit)
    # Independent baseline and effect on separate linear grids. Bilinear
    # interpolation of the normal CDF has absolute error at most
    # 2 * max |Phi''| / (8 * GRID**2) < 9.24e-7, plus the CDF error.
    step = sd / GRID

    def deposit(x):
        u = (x - x.min()) / step
        j = u.astype(int)
        y = u - j
        m = int(j.max()) + 2
        return np.bincount(j, weights=w * (1 - y), minlength=m) + np.bincount(
            j + 1, weights=w * y, minlength=m
        )

    left, right = deposit(b), deposit(d)
    size = len(left) + len(right) - 1
    length = 1 << (size - 1).bit_length()
    spectrum = np.fft.rfft(left, length) * np.fft.rfft(right, length)
    mass = np.fft.irfft(spectrum, length)[:size]
    grid = b.min() + d.min() + step * np.arange(size) + drift
    return float(np.clip(mass @ _below(grid, limit, sd), 0, 1))


def compare(
    baseline, change, *, weights=None, limit=7, drift=0, sd=parallel.REFERENCE_SD
):
    """Control and active rates under three assumptions about heterogeneity.

    'independent' breaks the link between baseline and modeled response.
    The overlap calculations instead vary dependence of the two background
    outcomes, keeping both arm rates and the individual responses fixed.
    """
    limit, drift, sd = settings(limit, drift, sd)
    b, d, w = _inputs(baseline, change, weights)
    avg = float(w @ d)
    # Preserve an exact constant change at a strict threshold.
    if np.all(d == d[0]):
        avg = float(d[0])
    c = _below(b + drift, limit, sd)
    a = _below(b + d + drift, limit, sd)
    placebo = float(np.clip(w @ c, 0, 1))
    linked = float(np.clip(w @ a, 0, 1))
    mean = float(np.clip(w @ _below(b + avg + drift, limit, sd), 0, 1))
    independent = (
        linked
        if np.all(b == b[0]) or np.all(d == d[0])
        else _product(b, d, w, drift, limit, sd)
    )
    # Conditional on the modeled row. P(A event and no control event)
    # ranges from max(0,a-c) to min(a,1-c). Each bound is achievable.
    return {
        "control": placebo,
        "linked": linked,
        "mean": mean,
        "independent": independent,
        "mean_change_pp": avg,
        "only_active": {
            "min": float(w @ np.maximum(a - c, 0)),
            "max": float(w @ np.minimum(a, 1 - c)),
            "independent_errors": float(w @ (a * (1 - c))),
        },
        "only_control": {
            "min": float(w @ np.maximum(c - a, 0)),
            "max": float(w @ np.minimum(c, 1 - a)),
            "independent_errors": float(w @ (c * (1 - a))),
        },
    }
