"""Compatibility of two observed recovery windows with passive relaxation.

See WALK_RETURN_PROTOCOL.md. Work in physical units and include zero and
infinite time constants as limits. No division by a small measured change.
"""

from __future__ import annotations

import numpy as np


def average(z):
    """Mean of z**u over 1.5 <= u <= 2.5, where z = exp(-30/tau)."""
    z = np.asarray(z, dtype=float)
    if not np.isfinite(z).all() or np.any((z < 0) | (z > 1)):
        raise ValueError("Expected a retention in [0,1]")
    return _a(z)


def _a(z):
    # The factor z**1.5 gives the exact zero limit. log(1)=0 uses the
    # removable limit (z-1)/log(z) -> 1.
    log = np.log(np.maximum(z, np.finfo(float).tiny))
    return z * np.sqrt(z) * np.divide(z - 1, log, out=np.ones_like(z), where=z != 1)


def inverse(retention):
    """Invert the uniform first window only, without any subsequent value."""
    r = np.asarray(retention, dtype=float)
    if not np.isfinite(r).all() or np.any((r < 0) | (r > 1)):
        raise ValueError("Expected a first-window mean in [0,1]")
    lo = np.zeros_like(r)
    hi = np.ones_like(r)
    for _ in range(52):
        mid = (lo + hi) / 2
        below = _a(mid) < r
        lo = np.where(below, mid, lo)
        hi = np.where(below, hi, mid)
    return np.where((r == 0) | (r == 1), r, (lo + hi) / 2)


def _fixed(b, e, u, v):
    """Exact L-infinity distance to the curve and its convex hull.

    Reflect a negative excursion, then rotate to midpoint and half-gap.
    The metric becomes L1. Both window predictions increase together, so
    the half-gap is 1-Lipschitz as a function of midpoint. Projecting the
    measured midpoint to the available interval is therefore optimal for
    the curve and for every gap between the curve and the diagonal.
    """
    d = np.abs(e - b)
    sign = np.where(e >= b, 1.0, -1.0)
    m = sign * ((u + v) * 0.5 - b)
    gap = sign * (u - v) * 0.5
    clipped = np.minimum(d, np.maximum(m, 0))
    outside = np.abs(m - clipped)
    lo = np.zeros_like(m)
    hi = np.ones_like(m)
    for _ in range(48):
        z = (lo + hi) / 2
        lower = d * _a(z) * (1 + z) < 2 * clipped
        lo = np.where(lower, z, lo)
        hi = np.where(lower, hi, z)
    z = (lo + hi) / 2
    limit = np.where((clipped <= 0) | (clipped >= d), 0, d * _a(z) * (1 - z) * 0.5)
    return outside + np.abs(gap - limit), outside + np.maximum(0, np.maximum(-gap, gap - limit))


def bounds(reference, end, first, second):
    """Minimum common tolerances for one rate, a mixture, then movable anchors.

    In a fixed orientation the widest permitted pair of anchors contains
    every narrower anchored mixture. Reweight the original components and
    add the two limiting rates (immediate reset, permanent persistence).
    Check both orientations since the two anchor intervals may overlap.
    """
    b, e, u, v = np.broadcast_arrays(*(np.asarray(x, dtype=float) for x in (reference, end, first, second)))
    if not all(np.isfinite(a).all() for a in (b, e, u, v)):
        raise ValueError("Expected finite anchor and window means")
    single, mix = _fixed(b, e, u, v)
    lo = np.zeros_like(mix)
    hi = mix.copy()
    for _ in range(42):
        eps = (lo + hi) / 2
        possible = np.zeros_like(mix, dtype=bool)
        for sign in (1, -1):
            left = sign * b - eps
            right = sign * e + eps
            _, dist = _fixed(left, right, sign * u, sign * v)
            possible |= (right >= left) & (dist <= eps)
        lo = np.where(possible, lo, eps)
        hi = np.where(possible, eps, hi)
    return {"single": single, "mixture": mix, "movable": hi}
