"""Check absolute-error optima by enumerating every partition of each clock."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_clock_data as data
else:
    import meal_clock_data as data


def point_weights(x):
    """Reconstruct the three-level mean without the training implementation."""
    out = np.zeros_like(x.empty)
    for pid in sorted(set(x.person)):
        ids = np.flatnonzero(x.person == pid)
        for i in ids:
            row = out[i, x.first[i] - 1 :]
            row[:] = 1.0 / (len(row) * len(ids) * len(set(x.person)))
    return out


def brute(x, clock):
    """One minimizer per interval, then up to 2^11 contiguous partitions."""
    weights = point_weights(x)
    levels = np.broadcast_to(np.arange(12), x.glucose.shape)
    if clock == "elapsed":
        levels = levels - x.first[:, None] + 1
    n = 12
    blocks = {}
    for a in range(n):
        for b in range(a + 1, n + 1):
            ok = (weights > 0) & (levels >= a) & (levels < b)
            z = x.empty[ok]
            y = x.glucose[ok]
            slope = x.full[ok] - z
            weight = weights[ok]
            good = slope != 0
            # Each non-flat absolute-value term contributes a derivative
            # jump of twice its weight times the magnitude of its slope.
            deriv = weight[good] * abs(slope[good])
            thresholds = (y[good] - z[good]) / slope[good]
            if len(deriv):
                order = np.argsort(thresholds)
                crossing = np.flatnonzero(2 * np.cumsum(deriv[order]) >= deriv.sum())[0]
                best = float(np.clip(thresholds[order[crossing]], 0, 1))
            else:
                best = 0.0
            cost = weight @ np.abs(y - z - best * slope)
            blocks[a, b] = (best, cost)
    score = np.inf
    for pattern in range(2 ** (n - 1)):
        left = 0
        previous = 0.0
        risk = 0.0
        for right in range(1, n + 1):
            if right < n and not (pattern & (1 << (right - 1))):
                continue
            w, cost = blocks[left, right]
            if w < previous:
                break
            risk += cost
            previous = w
            left = right
        else:
            score = min(score, risk)
    return float(score), float(blocks[0, n][1])


def verify(w, fit):
    for name in ("issue", "elapsed"):
        score, shared = brute(w, name)
        np.testing.assert_allclose(
            [score, shared],
            [fit["calibration_mae"][name], fit["calibration_mae"]["shared"]],
            rtol=0,
            atol=1e-10,
        )
        print(name, 2048, "partitions", score, shared)
    for key, clock in fit["parameters"].items():
        a = np.asarray(clock)
        if not np.all((a >= 0) & (a <= 1)) or not np.all(np.diff(a) >= 0):
            raise ValueError("Bounds")
        base = point_weights(w)
        index = np.broadcast_to(np.arange(12), base.shape)
        if key == "elapsed":
            index = index - w.first[:, None] + 1
        if key == "shared" and np.ptp(a) != 0:
            raise ValueError("Shared weights")
        pred = w.empty + (w.full - w.empty) * a[np.maximum(index, 0)]
        np.testing.assert_allclose(
            (base * np.abs(w.glucose - pred)).sum(),
            fit["calibration_mae"][key],
            rtol=0,
            atol=1e-10,
        )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    w = data.make(p.parse_args().root, "duke")
    verify(w, json.loads((data.HERE / "meal_clock_fit.json").read_bytes()))


if __name__ == "__main__":
    main()
