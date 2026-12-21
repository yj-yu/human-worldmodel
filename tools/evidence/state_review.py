"""Independent direct sums at a history boundary, without a recurrence."""

from __future__ import annotations

import numpy as np


def reference(series):
    """Ten scalar state components per arm, calculated from an older prefix."""
    keys = ("coverage", "mean", "spread", "weighted", "summary")
    out = {
        key: np.array([0.0, 0.0, 24.0, 24.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
        for key in keys
    }
    for k, center, scale in ((0, 100.0, 20.0), (1, 75.0, 15.0)):
        where = np.flatnonzero(np.isfinite(series[:, k]))
        if len(where) == 0:
            continue
        age = len(series) - 1 - where
        z = (series[where, k].astype(float) - center) / scale
        bounded = np.clip(z, -3.0, 3.0)
        weights = np.exp2(-age / 144.0)
        w = float(weights.sum())
        for key in keys:
            out[key][8 + k] = w
        for key in ("mean", "spread"):
            out[key][4 + k] = bounded.mean() * w
        out["mean"][6 + k] = bounded.mean() ** 2 * w
        out["spread"][6 + k] = np.mean(bounded**2) * w
        for key in ("weighted", "summary"):
            out[key][4 + k] = np.dot(bounded, weights)
            out[key][6 + k] = np.dot(bounded**2, weights)
        out["summary"][k] = z[-1]
        out["summary"][2 + k] = min(age[-1], 24)
    return out


def verify(sessions, index, prefix):
    direct = [
        reference(sessions[i].series[: end - 24])
        for i, end in zip(index.session, index.step, strict=True)
    ]
    errors = {}
    for key in direct[0]:
        estimate = prefix.initial(key)
        expected = np.stack([row[key] for row in direct])
        np.testing.assert_allclose(estimate, expected, rtol=1e-12, atol=5e-11)
        errors[key] = float(np.max(np.abs(estimate - expected)))
    return errors
