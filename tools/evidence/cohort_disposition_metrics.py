"""Shape error for irregular time grids and matched mean profiles."""

from __future__ import annotations

import numpy as np

from . import cohort_disposition_lock as design


def check(t, y):
    if (
        t.ndim != 1
        or len(t) < 2
        or t.shape != y.shape
        or not np.isfinite([t, y]).all()
        or np.min(y) < 0
        or not np.all(np.diff(t) > 0)
    ):
        raise ValueError("Expected finite concentrations at increasing draw times")


def area(t, y):
    """Signed integral of the line through the sampled values."""
    return float(np.sum(np.diff(t) * (y[1:] + y[:-1])) * 0.5)


def absolute(t, e):
    """Integrate |error|, not the linear interpolant of |error|.

    On a crossing segment with endpoint magnitudes a and b the
    two triangular bases are a/(a+b) and b/(a+b) times its width.
    """
    a = np.abs(e[:-1])
    b = np.abs(e[1:])
    same = (a + b) * 0.5
    cross = e[:-1] * e[1:] < 0
    same[cross] = 0.5 * (a[cross] ** 2 + b[cross] ** 2) / (a[cross] + b[cross])
    return float(np.dot(same, np.diff(t)))


def characteristics(t, y):
    check(t, y)
    top = int(np.argmax(y))
    return {"auc": area(t, y), "peak": float(y[top]), "peak_h": float(t[top])}


def evaluate(t, y, p):
    """Point error and exact integrated discrepancy on the observed grid."""
    check(t, y)
    result = characteristics(t, p)
    auc = area(t, y)
    if auc <= 0:
        raise ValueError("Zero exposure")
    e = p - y
    return {
        **result,
        "bias_auc": result["auc"] - auc,
        "relative_auc": result["auc"] / auc - 1,
        "mae": float(abs(e).mean()),
        "absolute_area": absolute(t, e),
        "normalized": absolute(t, e) / auc,
    }


def windows(t, y, p):
    """Use exact boundary interpolation for areas. Count real samples once."""
    out = {}
    for name, start, end in (("rise", 0, 2), ("middle", 2, 8), ("late", 8, 24)):
        a = max(start, t[0])
        b = min(end, t[-1])
        if b <= a:
            continue
        points = (t <= end) & ((t > start) if start else (t >= 0))
        times = np.r_[a, t[(t > a) & (t < b)], b]
        real = np.interp(times, t, y)
        predicted = np.interp(times, t, p)
        e = predicted - real
        out[name] = {
            "hours": [float(a), float(b)],
            "draws": int(points.sum()),
            "mae": float(np.mean(abs(p[points] - y[points]))) if points.any() else None,
            "auc": area(times, real),
            "bias_auc": area(times, e),
            "absolute_area": absolute(times, e),
        }
    return out


def pair(single, combined):
    """Compare arm means over their shared time span.

    Respect distinct peak sampling grids. Also show the effect of
    retaining only common draws as a sensitivity analysis.
    """
    t = single.hours[single.scored]
    u = combined.hours[combined.scored]
    if single.n != combined.n or t[0] != u[0] or t[-1] != u[-1]:
        raise ValueError("Unmatched mean profiles")

    def on(grid):
        p = np.interp(grid, t, single.ng_ml[single.scored])
        q = np.interp(grid, u, combined.ng_ml[combined.scored])
        a = characteristics(grid, p)
        b = characteristics(grid, q)
        return {
            "samples": len(grid),
            "alone": a,
            "combination": b,
            "auc_ratio": b["auc"] / a["auc"],
            "peak_ratio": b["peak"] / a["peak"],
            "normalized": absolute(grid, q - p) / a["auc"],
        }

    return {"union": on(np.union1d(t, u)), "common": on(np.intersect1d(t, u))}


def primary(profiles):
    """Equal study weights. Return all four pairwise differences."""
    pairs = [profiles[k]["scores"] for k in design.PRIMARY]

    def metric(k):
        return np.array([row[k]["normalized"] for row in pairs])

    avg = {k: float(np.mean(metric(k))) for k in design.PARENT}
    delta = metric("virtual") - metric("one")
    return {
        "arms": list(design.PRIMARY),
        "mean_normalized": avg,
        "virtual_minus_one": dict(zip(design.PRIMARY, delta.tolist(), strict=True)),
        "delta": float(np.mean(delta)),
        "without_arm": {
            name: float(np.delete(delta, i).mean())
            for i, name in enumerate(design.PRIMARY)
        },
        "virtual_minus_transit": float(np.mean(metric("virtual") - metric("transit"))),
        "transit_minus_reference": float(
            np.mean(metric("transit") - metric("reference"))
        ),
    }
