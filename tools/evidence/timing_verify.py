"""Check the playback clock with explicit dot products and a direct spectral check."""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_timing as c
else:
    import effort_timing as c


def lag(x):
    """Independent time-domain implementation with no FFT or running sums."""
    y = x - x.mean(axis=1)[:, None]

    def dot(a, b):
        return np.einsum("ij,ij->", a, b, optimize=False)

    coeff = {}
    for m in range(48, 561):
        a, b = y[:, m:], y[:, :-m]
        z = dot(a, a) * dot(b, b)
        coeff[m] = dot(a, b) / np.sqrt(z) if z > 0 else np.nan
    peaks = [
        m
        for m in range(49, 560)
        if coeff[m - 1] < coeff[m] >= coeff[m + 1] and coeff[m] >= 0.35
    ]
    if not peaks:
        return np.nan
    threshold = 0.85 * max(coeff[m] for m in peaks)
    j = next(m for m in peaks if coeff[m] >= threshold)
    offset = coeff[j] - coeff[j - 1]
    width = offset + coeff[j] - coeff[j + 1]
    return 60 * 128 / (j - 0.5 + offset / width)


def harmonic(x):
    """Compute the selected bin plus both neighbors by scalar Fourier projection."""
    cycles = c.peak(x)
    k = round(cycles * 131072 / (60 * 128))
    t = np.arange(x.shape[1])
    y = (x - np.mean(x, axis=1)[:, None]) * (
        0.5 - 0.5 * np.cos(2 * np.pi * t / (len(t) - 1))
    )

    def power(j):
        v = 2 * np.pi * t * j / 131072
        return np.sum((y @ np.cos(v)) ** 2 + (y @ np.sin(v)) ** 2)

    test = [j for j in range(k - 1, k + 2) if 48 * j <= 131072 <= 560 * j]
    if k not in test or max(power(j) for j in test) > power(k) * (1 + 1e-10):
        raise ValueError("Spectral peak")
    return cycles


def paired(x, y):
    if not np.isfinite([x, y]).all() or max(x, y) * 39 > 41 * min(x, y):
        return None
    return (x + y) / 2


def check(folder):
    result = json.loads(c.RESULT.read_text())["methods"]
    seen = defaultdict(int)
    rates = defaultdict(dict)
    wins = defaultdict(int)
    n = 0
    worst = 0.0
    for who in range(1, 11):
        with c.d.raw.open_cache(folder, who) as cache:
            for name in sorted(cache.files):
                if not name.endswith("_motion"):
                    continue
                raw = cache[name]
                for k in map(int, np.unique(raw[1])):
                    if k >= 22 or k == 10:
                        continue
                    ii = np.flatnonzero(raw[1] == k)
                    if not np.all(np.diff(ii) == 1):
                        raise ValueError("Repeated stage")
                    seen[k] += 1
                    windows = []
                    time = raw[0, ii] - raw[0, ii[0]]
                    for at in (60, 210):
                        pick = ii[(time >= at) & (time < at + 120)]
                        if len(pick) not in (15359, 15360, 15361):
                            windows.append(None)
                            continue
                        pair = []
                        for j in (8, 11):
                            block = raw[j : j + 3, pick]
                            a, b = lag(block), c.rate(block)
                            if np.isfinite(a) != np.isfinite(b):
                                raise ValueError("Missing lag")
                            if np.isfinite(a):
                                worst = max(worst, abs(a - b))
                            harmonic(block)
                            n += 1
                            pair.append(a)
                        windows.append(paired(*pair))
                    if None in windows:
                        continue
                    v = paired(*windows)
                    if v is None:
                        continue
                    if who in rates[k]:
                        raise ValueError("Repeated person and command")
                    if 15 <= k <= 18:
                        target = 100 if k == 18 else 70
                        wins[target] += int(abs(v - target) <= target / 20)
                    else:
                        v *= 2
                    rates[k][who] = v
    if worst > 1e-7:
        raise ValueError("Period implementation")
    lag_data = result["lag"]
    for k in seen:
        target = lag_data["codes"][str(k)]
        if seen[k] != target["stages"] or len(rates[k]) != target["accepted"]:
            raise ValueError("Coverage")
        if len(rates[k]) >= 5:
            np.testing.assert_allclose(
                np.percentile(list(rates[k].values()), [25, 50, 75]),
                target["quartiles"],
                atol=6e-7,
                rtol=0,
            )
        elif target["quartiles"] is not None:
            raise ValueError("Small group")
    for rpm in (70, 100):
        if wins[rpm] != lag_data["cycling"][str(rpm)]["passed"]:
            raise ValueError("Cycle target")
    print(
        "Verified",
        sum(seen.values()),
        "stages,",
        n,
        "ankle traces. Max rate difference",
        worst,
    )


if __name__ == "__main__":
    check(Path(sys.argv[1]))
