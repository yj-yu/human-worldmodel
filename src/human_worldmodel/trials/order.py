"""Pairwise order probabilities for two independent future log-scale assays.

The two draws are independent even when two visits use the same simulation
bank. Linear deposition on a common grid avoids the quadratic all-draw
loop without replacing the mixture by one fitted Normal distribution.
"""

from __future__ import annotations

import numpy as np

from . import levels


def _valid(forecasts):
    if not forecasts:
        raise ValueError("Need one or more forecasts")
    if not 0.01 <= forecasts[0].sigma <= 1:
        raise ValueError("Residual SD out of range")
    periods = forecasts[0].logs.shape
    if len(periods) != 2 or not periods[-1]:
        raise ValueError("Expected time columns")
    if len(forecasts) > 128:
        raise ValueError("Supply one batch at a time")
    for f in forecasts:
        if (
            f.sigma != forecasts[0].sigma
            or f.logs.ndim != 2
            or f.logs.shape[1] != periods[-1]
            or f.logs.shape[0] < 1
            or f.weights.shape != (len(f.logs),)
            or not np.all(np.isfinite(f.logs))
            or not np.all(np.isfinite(f.weights) & (f.weights >= 0))
            or abs(f.weights.sum() - 1) > 1.0e-10
        ):
            raise ValueError("Incompatible posterior distributions")


def _deposit(forecasts, t, resolution):
    low = min(f.logs[:, t].min() for f in forecasts)
    high = max(f.logs[:, t].max() for f in forecasts)
    step = forecasts[0].sigma / resolution
    if high - low > 65532 * step:
        raise ValueError("Log range exceeds grid")
    size = 2 + int(np.ceil((high - low) / step))
    weights = np.zeros((len(forecasts), size))
    for i, f in enumerate(forecasts):
        x = (f.logs[:, t] - low) / step
        base = np.floor(x).astype(int)
        fraction = x - base
        weights[i] = np.bincount(
            base, f.weights * (1 - fraction), minlength=size
        ) + np.bincount(base + 1, f.weights * fraction, minlength=size)
    return weights, step


def _scores(weights, resolution):
    """Integrate Φ((x-y)/√(2v)) on a grid. No periodic boundary."""
    n = weights.shape[1]
    kernel = levels.normal(np.arange(1 - n, n) / (resolution * np.sqrt(2)))
    length = 1 << (3 * n - 3).bit_length()
    # Each row j of cdf is the conditional probability that j lies
    # below grid center i, allowing for both independent reading errors.
    hz = np.fft.rfft(kernel, length)
    cdf = np.fft.irfft(np.fft.rfft(weights, length, axis=1) * hz, length, axis=1)[
        :, n - 1 : 2 * n - 1
    ]
    p = weights @ cdf.T
    # Φ(0) and complementarity are exact by construction.
    return np.clip(0.5 + 0.5 * (p - p.T), 0.0, 1.0)


def probabilities(forecasts):
    """P(future reading a > b) at each target, axes [a,b,horizon]."""
    fs = tuple(forecasts)
    _valid(fs)
    out = []
    for t in range(fs[0].logs.shape[1]):
        weights, _ = _deposit(fs, t, 128)
        out.append(_scores(weights, 128))
    return np.stack(out, axis=2)


def ratio(a, b):
    """P10, geometric-center ratio, P90 and P(A>B) for independent readings."""
    _valid((a, b))
    center = np.exp(a.log_mean - b.log_mean)
    probs = probabilities((a, b))[0, 1]
    bands = []
    for t in range(len(center)):
        (wa, wb), step = _deposit((a, b), t, 128)
        n = len(wa)
        # Distribution on signed, zero-centered log differences. Discard
        # roundoff density in tails by using direct nonnegative convolution.
        ia = np.flatnonzero(wa)
        ib = np.flatnonzero(wb)
        if len(ia) * len(ib) > 100_000_000:
            raise ValueError("Large pair grid")
        mass = np.zeros(2 * n - 1)
        chunk = max(1, 500000 // len(ib))
        for offset in range(0, len(ia), chunk):
            ix = ia[offset : offset + chunk]
            mass += np.bincount(
                (ix[:, None] - ib[None, :] + n - 1).ravel(),
                weights=(wa[ix, None] * wb[None, ib]).ravel(),
                minlength=2 * n - 1,
            )
        nonzero = mass > 0
        z = (np.flatnonzero(nonzero) - (n - 1)) * step
        f = levels.Forecast(z[:, None], mass[nonzero], float(a.sigma * np.sqrt(2)))
        bands.append(f.reading_interval()[:, 0])
    lo, hi = np.asarray(bands).T
    return {"ratio": center, "p_above": probs, "p10": lo, "p90": hi}
