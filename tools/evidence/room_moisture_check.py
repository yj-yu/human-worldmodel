"""Cross-check ROOM_MOISTURE_PROTOCOL with a scalar event scan and augmented least squares.

Pass the same directory as room_moisture.py. Shares only the literal reader,
channel list and constants. Never writes or shares sensor rows.
"""

import json
import sys
from collections import Counter
from math import cos, exp, isfinite, log, pi, sin
from pathlib import Path

import numpy as np

if __package__:
    from .room_moisture import OUTPUT, channels, series
else:
    from room_moisture import OUTPUT, channels, series

DT = 5 * 60 * 10**9


def p(t, h):
    if 0 <= t <= 50 and 1 <= h <= 100:
        return 0.06116441 * exp(log(10) * 7.5911386 * t / (t + 240.7263)) * h
    return float("nan")


def detect(col, prior):
    ns, lt, lh, bt, bh, at, ah = col
    counts = Counter(ns.tolist())
    L, B, A = (
        [p(t, h) for t, h in zip(u, v, strict=True)]
        for u, v in [(lt, lh), (bt, bh), (at, ah)]
    )
    seen = {int(x): i for i, x in enumerate(ns) if counts[x] == 1 and x % DT == 0}
    out = []
    for i in seen.values():
        if (
            i < 15
            or i + 6 >= len(ns)
            or not (A[i] - A[i - 3] >= 2 and A[i] - A[i - 3] - L[i] + L[i - 3] >= 1.5)
        ):
            continue
        t = int(ns[i])
        if not all(seen.get(t + k * DT) == i + k for k in range(-15, 7)):
            continue
        if not all(
            isfinite(v[j]) for j in range(i - 15, i + 1) for v in (L, B, A)
        ) or not isfinite(L[i + 6]):
            continue
        if any(
            A[j] - A[j - 3] >= 2 and A[j] - A[j - 3] - L[j] + L[j - 3] >= 1.5
            for j in range(i - 12, i)
        ):
            continue
        if prior:
            j = seen.get(t - 288 * DT)
            k = seen.get(t - 291 * DT)
            if j is None or k is None or not (isfinite(A[j]) and isfinite(A[k])):
                continue
            alt = [A[j] - L[i], A[j] - A[k]]
        else:
            alt = [p(22, ah[i]) - L[i], p(22, ah[i]) - p(22, ah[i - 3])]
        ph = (t % (86400 * 10**9)) * 2 * pi / (86400 * 10**9)
        out.append(
            [
                L[i],
                L[i] - L[i - 3],
                L[i] - L[i - 12],
                B[i] - L[i],
                B[i] - B[i - 3],
                sin(ph),
                cos(ph),
                A[i] - L[i],
                A[i] - A[i - 3],
                *alt,
                L[i + 6] - L[i],
            ]
        )
    return np.array(out)


def l2(train, held):
    """Center and scale with per-house moments. Stack nine or seven penalty rows."""
    mu = np.mean([a[:, :-1].mean(axis=0) for a in train], axis=0)
    std = np.sqrt(
        np.mean([((a[:, :-1] - mu) ** 2).mean(axis=0) for a in train], axis=0)
    )
    std[std == 0] = 1

    def x(a):
        return np.column_stack((np.ones(len(a)), (a[:, :-1] - mu) / std))

    n = len(mu) + 1
    A = np.vstack(
        [x(a) / np.sqrt(len(a) * len(train)) for a in train] + [0.1 * np.eye(n)[1:]]
    )
    b = np.concatenate(
        [a[:, -1] / np.sqrt(len(a) * len(train)) for a in train] + [np.zeros(n - 1)]
    )
    coef = np.linalg.lstsq(A, b, rcond=None)[0]
    return x(held) @ coef


def verify(path):
    panels = json.loads(OUTPUT.read_text())
    tables = dict(series(path, reader=channels))
    for key, alt in [("primary", "fixed"), ("timing", "prior_day")]:
        data = {str(i): detect(cols, key == "timing") for i, cols in tables.items()}
        panel = panels[key]
        for house, events in data.items():
            assert len(events) == panel["coverage"][house]["used"], (key, house)
        errors = []
        for house, fold in panel["folds"].items():
            events = data[house]
            for name, columns in [
                ("hold", []),
                ("local", list(range(7))),
                ("pulse", list(range(9))),
                (alt, [*range(7), 9, 10]),
            ]:
                idx = [*columns, -1]
                train = [data[k][:, idx] for k in panel["folds"] if k != house]
                delta = l2(train, events[:, idx]) if columns else np.zeros(len(events))
                actual = events[:, -1]
                error = delta - actual
                metrics = fold["metrics"][name]
                for label, value in [
                    ("mae", abs(error).mean()),
                    ("rmse", np.linalg.norm(error) / np.sqrt(len(error))),
                    ("bias", error.mean()),
                ]:
                    errors.append(abs(value - metrics[label]))
                code = (events[:, 0] + delta > p(12, 100)).astype(int) * 2 + (
                    events[:, 0] + actual > p(12, 100)
                ).astype(int)
                for k, v in enumerate(
                    ["correct_negative", "miss", "false_alarm", "hit"]
                ):
                    assert np.count_nonzero(code == k) == fold["above_12C"][name][v]
        assert max(errors) <= 5.01e-8, (key, max(errors))
        print(
            key,
            sum(map(len, data.values())),
            len(errors),
            "scores, max absolute difference",
            max(errors),
        )


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
