"""Survey-weighted 10/50/90 quantile fits and paired evaluation.

Fitting, survey ingestion and design variances need optional dependencies.
Reading frozen evaluations and calculating point metrics need NumPy only.
"""

from __future__ import annotations

import math

import numpy as np

PROBS = (0.1, 0.5, 0.9)


def weighted(values, mass, p):
    j = np.argsort(values)
    return float(values[j[np.searchsorted(np.cumsum(mass[j]), p)]])


def loss(beta, x, y, w, p, smooth, ridge):
    """Softplus approximation to pinball loss, unpenalized intercept."""
    from scipy.special import expit

    delta = y - x @ beta
    neff = w.sum() ** 2 / (w @ w)
    g = np.r_[0, beta[1:]] * ridge / neff
    value = w @ (p * delta + smooth * np.logaddexp(0, -delta / smooth)) + 0.5 * (
        beta @ g
    )
    grad = x.T @ (w * (expit(-delta / smooth) - p)) + g
    return value, grad


def regress(x, y, w, p, smooth, ridge):
    from scipy.optimize import minimize

    initial = np.zeros(x.shape[1])
    initial[0] = weighted(y, w, p)
    z = minimize(
        loss,
        initial,
        args=(x, y, w, p, smooth, ridge),
        jac=True,
        method="BFGS",
        options={"gtol": 1e-10, "maxiter": 1000},
    )
    if not np.all(np.isfinite(z.x)) or np.max(np.abs(z.jac)) > 5e-7:
        raise ValueError("Quantile regression did not converge")
    return z.x


def losses(y, raw, bounds):
    if (
        y.ndim != 1
        or raw.shape != (len(y), 3)
        or not np.all(np.isfinite(y))
        or not np.all(np.isfinite(raw))
    ):
        raise ValueError("Missing or incompatible score inputs")
    ordered = np.sort(raw, axis=1)
    lo, median, hi = ordered.T
    res = median - y
    u = y[:, None] - ordered
    target = np.asarray(PROBS)
    qloss = np.maximum(u * target, u * (target - 1))
    return {
        "mae": abs(res),
        "mql": qloss.mean(axis=1),
        "bias": res,
        "mse": res**2,
        "coverage": (y >= lo) & (y <= hi),
        "lower_miss": y < lo,
        "upper_miss": y > hi,
        "width": hi - lo,
        "interval_score": hi
        - lo
        + 10 * (np.maximum(0, lo - y) + np.maximum(0, y - hi)),
        "crossing": np.any(np.diff(raw, axis=1) < 0, axis=1),
        "scenario_outside": np.any(
            (ordered < bounds[0]) | (ordered > bounds[1]), axis=1
        ),
    }


def metrics(y, values, w, bounds):
    if not len(w) or np.any(~np.isfinite(w)) or np.any(w <= 0) or len(w) != len(y):
        raise ValueError("Invalid weights")
    z = w / w.sum()

    def score(d):
        sums = {k: float(z @ x) for k, x in d.items()}
        sums["rmse"] = math.sqrt(sums.pop("mse"))
        return sums

    supported = (y >= bounds[0]) & (y <= bounds[1])
    return {
        "n": len(y),
        "effective": float(1 / (z @ z)),
        "outside": int(np.sum(~supported)),
        "share_outside": float(z @ ~supported),
        "max_weight": float(z.max()),
        "scores": {k: score(d) for k, d in values.items()},
    }


def design_difference(frame, units, w, x):
    """Paired survey-weighted mean loss difference (linearized with-replacement SE)."""
    from scipy.stats import t

    key = ("cycle", "stratum", "psu")
    z = w / w.sum()
    estimate = float(z @ x)
    value = z * (x - estimate)
    towns = {tuple(k): 0.0 for k in units[list(key)].itertuples(index=False, name=None)}
    for town, v in zip(
        frame[list(key)].itertuples(index=False, name=None), value, strict=True
    ):
        if town not in towns:
            raise ValueError("Missing masked sampling unit")
        towns[town] += float(v)
    strata = {}
    for (era, h, _), score in towns.items():
        strata.setdefault((era, h), []).append(score)
    if any(len(v) < 2 for v in strata.values()):
        raise ValueError("Unpaired survey design")
    variance = sum(len(v) * np.var(v, ddof=1) for v in strata.values())
    df = len(towns) - len(strata)
    se = math.sqrt(variance)
    width = t.ppf(0.975, df) * se
    return {
        "delta": estimate,
        "se": se,
        "df": df,
        "lo": estimate - width,
        "hi": estimate + width,
    }
