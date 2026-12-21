"""Independent check of the pulse width feature set, optimizer and new reading."""

from __future__ import annotations

from itertools import pairwise

import numpy as np
from scipy.optimize import least_squares

if __package__:
    from . import condition_check as law
else:
    import condition_check as law


def pulse(x, y):
    p = x.readings[:, 23:30, 1].astype(float)
    rows = []
    for i, values in enumerate(p):
        valid = [abs(a - b) for a, b in pairwise(values) if np.isfinite(a + b)]
        change = values[-1] - values[0]
        rows.append(
            [change, abs(change), max(valid, default=0.0), values[-1] - y[i, 5, 1]]
        )
    return np.column_stack(
        [np.ones(len(rows)), np.clip(np.array(rows) / 15, -4.0, 4.0)]
    )


def fit(x, weight, relative):
    # Solve all five score equations by finite-difference least squares.
    # Unlike the primary implementation, do not eliminate the intercept.
    def gradient(w):
        a = x @ w
        out = x.T @ (weight * (1 - relative**2 * np.exp(-2 * a)))
        out[1:] += 0.2 * w[1:]
        return out

    result = least_squares(
        gradient,
        np.zeros(x.shape[1]),
        jac="3-point",
        ftol=1e-12,
        xtol=1e-12,
        gtol=1e-12,
    )
    if not result.success or abs(result.fun).max() > 1e-8:
        raise ArithmeticError("Independent fit failed")
    return result.x


def inner(w, forecast):
    """Re-estimate each omitted person's primary labels with the independent
    moment code and reverse scalar updates in physical sensor units.
    """
    out = np.zeros(len(forecast))
    for person in np.unique(w.people):
        other = w.people != person
        mu, c = law.independent_law(
            w.people[other],
            (w.future[other].astype(float) - forecast[other]).reshape(-1, 48),
        )
        for i in np.flatnonzero(~other):
            residual = (w.future[i, :6].astype(float) - forecast[i, :6]).flatten()
            z, cov = law.sequential(mu, c, residual)
            out[i] = abs(w.future[i, 11, 1] - forecast[i, 11, 1] - z[1]) / cov[1]
    return out


def verify(wa, cal, train, params, wb, first, curve, results, policy):
    def close(a, b, atol=1e-7):
        np.testing.assert_allclose(a, b, rtol=0, atol=atol)
        return np.max(abs(a - b))

    weights = np.zeros(len(cal))
    for k in np.unique(wa.people):
        mask = wa.people == k
        weights[mask] = 1 / (8 * mask.sum())
    x = pulse(wa, cal)
    raw = inner(wa, cal)
    observed = train.relative[:, 0, 1]
    error = close(raw, observed, 1e-8)
    constant = np.log(np.sqrt(weights @ raw**2))
    w = fit(x, weights, raw)
    close(params["constant"][0, 1, 0], constant)
    close(params["pulse"][0, 1], w)
    close(x[:, 1:], train.features[:, 0, 4:8], 1e-10)
    w2 = results["original"].half[:, 0, 1] * np.exp(pulse(wb, first) @ w)
    gap = close(w2, results["pulse"].half[:, 0, 1], 1.0e-5)
    # The extra pair can appear at vector coordinates 16 and 17 only.
    scale = np.tile([20.0, 15.0], 24)
    mu = curve.mean * scale
    c = curve.cov * scale[:, None] * scale[None, :]
    later = []
    for k in ("extra_pair", "extra_pulse"):
        for i in range(len(first)):
            delta = (wb.future[i, :9].astype(float) - first[i, :9]).flatten()
            delta[12:16] = np.nan
            if k == "extra_pulse":
                delta[16] = np.nan
            v, a = law.sequential(mu, c, delta)
            later.append(abs(results[k].center[i, 0, 1] - first[i, 11, 1] - v[1]))
            later.append(abs(results[k].half[i, 0, 1] - 1.6448536269514722 * a[1]))
    if max(later) > 1e-7:
        raise ArithmeticError("Extra reading mismatch")
    return {
        "train_bins": len(cal),
        "test_bins": len(first),
        "policy": policy,
        "inner_max": error,
        "pulse_width_max": 2 * gap,
        "extra_max": max(later),
    }
