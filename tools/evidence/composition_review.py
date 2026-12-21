"""Independent reconstruction of the primary contrast.

Reuses the validated source windows and fold files. Rebuilds past sensor
channels, empty logs, the four recurrences, the paired eligibility mask
and the nested means independently of composition_score.
"""

from __future__ import annotations

from collections import defaultdict

import numpy as np

if __package__:
    from . import composition_train as train
else:
    import composition_train as train


def features(w):
    x = np.zeros((len(w.people), 48, 22), dtype=np.float32)
    x[:, :, :16] = w.logs
    for axis, (center, scale) in enumerate([(100, 20), (75, 15)]):
        values = w.readings[:, :24, axis].astype(float)
        measured = np.isfinite(values)
        x[:, :24, 18 + axis] = measured
        pos = np.arange(48)[None, :]
        index = np.maximum.accumulate(
            np.where(x[:, :, 18 + axis] == 1, pos, -24), axis=1
        )
        current = np.take_along_axis(values, np.maximum(0, index), axis=1)
        x[:, :, 16 + axis] = np.where(index >= 0, (current - center) / scale, 0)
        x[:, :, 20 + axis] = np.minimum(pos - index, 24) / 24
    return x


def replay(ensemble, w):
    x = features(w)
    result = {}
    for name, meal, activity in [
        ("Z", False, False),
        ("A", False, True),
        ("M", True, False),
        ("J", True, True),
    ]:
        u = x.copy()
        if not meal:
            u[:, 24:, [2, 3, 4, 5]] = 0
            u[:, 24:, [12, 13]] = 1
        if not activity:
            u[:, 24:, [6, 7, 8, 9, 10]] = 0
            u[:, 24:, 14] = 1
        result[name] = sum(
            train.m.numpy_predict(weights, u) for weights in ensemble
        ) / len(ensemble)
    result["D"] = result["M"] + (result["A"] - result["Z"])
    return result


def primary(w, root, baseline, expected, reference):
    rows = defaultdict(list)
    pairs = origins = 0
    max_diff = 0.0
    for k in range(7):
        which = np.flatnonzero(w.people % 7 == k)
        mask = w.logs[which, 24:, 2].max(1) != 0
        mask &= w.logs[which, 24:, 6:11].sum((1, 2)) > 0
        ids = which[mask]
        if not len(ids):
            continue
        group = w.subset(ids)
        ensemble, _ = train.load(w, root, baseline, train.APART, k)
        prediction = replay(ensemble, group)
        for key, y in prediction.items():
            max_diff = max(max_diff, float(np.abs(reference[key][ids] - y).max()))
        for rank, i in enumerate(ids):
            ate = moved = False
            measurements = []
            for j, (z, y) in enumerate(
                zip(w.logs[i, 24:], w.readings[i, 24:], strict=True)
            ):
                ate |= bool(z[2])
                moved |= any(z[6:11])
                if ate and moved and np.isfinite(y).all():
                    errors = [
                        np.abs(prediction[key][rank, j] - y) for key in ("J", "D")
                    ]
                    measurements.append(errors)
            pairs += len(measurements)
            origins += 1
            if not measurements:
                raise ValueError("Empty joint window")
            rows[w.people[i]].append(np.mean(measurements, axis=0))
    order = sorted(rows)
    if (len(order), origins) != (55, 1494) or max_diff > 1e-4:
        raise ValueError("Secondary forward pass disagreed")
    nested = np.array([np.mean(rows[i], axis=0) for i in order])
    scores = np.concatenate(
        [nested, (nested / [20, 15]).mean(axis=2, keepdims=True)], axis=2
    )
    for j, key in enumerate(["J", "D"]):
        if not np.allclose(scores[:, j, :], expected[key], rtol=0, atol=1e-5):
            raise ValueError("Independent aggregation failed")
    return {
        "people": len(order),
        "origins": origins,
        "pairs": pairs,
        "scalar_predictions_checked": origins * 24 * 2 * 5,
        "maximum_absolute_difference": max_diff,
        "difference": np.mean(scores[:, 0] - scores[:, 1], axis=0),
    }
