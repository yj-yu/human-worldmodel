"""Independent audit of the common clocks, features, split and closed-loop forecasts.

Rebuild the design per person from the fixed calendar. Solve augmented least
squares without forming normal equations. No source records in this script.
"""

from __future__ import annotations

import numpy as np

if __package__:
    from . import humet_model as model
    from . import humet_score as score
else:
    import humet_model as model
    import humet_score as score


# Absolute hours on a given study day -> 1-based measurement, event index.
DAYS = {
    2: ({8: 10, 10: 11, 12: 12, 13: 16, 14: 18, 15: 19, 16: 20}, {8: 0, 12: 0}),
    3: (
        {
            8: 21,
            9: 25,
            10: 27,
            11: 28,
            12: 29,
            13: 30,
            14: 31,
            15: 32,
            16: 33,
            17: 37,
            18: 39,
        },
        {8: 1, 12: 0, 16: 2},
    ),
    4: (
        {8: 40, 9: 42, 10: 44, 11: 45, 12: 46, 14: 48, 16: 50, 17: 54, 18: 56},
        {8: 3, 16: 4},
    ),
}
STARTS = {
    "A": (2, 12, 4),
    "B": (3, 12, 4),
    "glucose": (3, 8, 4),
    "cycling": (3, 16, 2),
    "cold": (4, 16, 2),
    "lipid": (4, 8, 4),
}
BASE = np.array([90, 10, 10])
STEP = np.array([20, 40, 6])


def row(z, episode, h, x):
    day, hour, _ = STARTS[episode]
    times, challenges = DAYS[day]
    now = hour + h
    trace = np.zeros(10)
    for t, event in challenges.items():
        if t <= now:
            trace[2 * event] += 0.2 ** (now - t)
            trace[2 * event + 1] += 0.7 ** (now - t)
    m = np.zeros(3)
    if hour > 8:
        m = (
            (z[times[hour - 4] - 1] + z[times[hour - 2] - 1]) / 2 - z[times[hour] - 1]
        ) * 2 ** (-h / 2)
    return np.r_[1, x, trace, m]


def pairs(z, omit):
    rows, labels = [], []
    for name, (day, hour, steps) in STARTS.items():
        if name in omit:
            continue
        times = DAYS[day][0]
        for h in range(steps):
            rows.append(row(z, name, h, z[times[hour + h] - 1]))
            labels.append(z[times[hour + h + 1] - 1])
    return np.array(rows), np.array(labels)


def solve(x, y, k):
    design = np.vstack([x[:, :k], np.eye(k)[1:]])
    response = np.vstack([y, np.zeros((k - 1, 3))])
    return np.linalg.lstsq(design, response, rcond=None)[0]


def run(z, name, w):
    day, hour, steps = STARTS[name]
    x = z[DAYS[day][0][hour] - 1]
    out = []
    for h in range(steps):
        y = row(z, name, h, x)[: len(w)] @ w * STEP + BASE
        out.append(y)
        x = (np.clip(y, 0, None) - BASE) / STEP
    return np.array(out)


def audit(a):
    z = (a - BASE) / STEP
    worst = 0.0
    count = 0
    main = {}
    for omit, names in [
        ((), tuple(STARTS)),
        (("A",), ("A",)),
        (("B", "cycling"), ("B",)),
    ]:
        predictions, _ = model.validate(a, omit, names)
        design = [pairs(person, omit) for person in z]
        if not omit:
            base = predictions
        for i in range(len(z)):
            x, y = [
                np.vstack(b)
                for b in zip(*(d for j, d in enumerate(design) if j != i), strict=True)
            ]
            expected = sum(v[2] for k, v in STARTS.items() if k not in omit)
            if len(x) != (len(z) - 1) * expected:
                raise ValueError("Unmatched training size")
            full = solve(x, y, 17)
            for key, w in (
                ("memory", full),
                ("refit", solve(x, y, 14)),
                ("masked", full[:14]),
            ):
                for name in names:
                    independent = run(z[i], name, w)
                    other = predictions[name][key][i]
                    np.testing.assert_allclose(
                        independent, other, rtol=1e-11, atol=1e-10
                    )
                    worst = max(worst, float(np.abs(independent - other).max()))
                    count += other.size
                    if not omit and name in ("A", "B"):
                        main[i, key, name] = independent[:, 0].clip(0)
    errors = {}
    for key in ("memory", "refit"):
        scores = []
        for i, values in enumerate(a):
            observed = values[[29, 30, 31, 32], 0] - values[[15, 17, 18, 19], 0]
            pred = main[i, key, "B"] - main[i, key, "A"]
            scores.append(np.abs(observed - pred).sum() / 4)
        errors[key] = np.mean(scores)
    diff = errors["memory"] - errors["refit"]
    fast = score.main_errors(a, base)
    np.testing.assert_allclose(
        diff, (fast["memory"] - fast["refit"]).mean(), atol=1e-10
    )
    # Replace all values outside the allowed opening triplet for the scored
    # person, including the other visit. Refit all arms before checking.
    checked = 0
    for i in range(len(z)):
        for name, kept in (("A", [9, 10, 11]), ("B", [20, 26, 28])):
            modified = a.copy()
            modified[i] = 999
            modified[i, kept] = a[i, kept]
            other, _ = model.validate(modified, names=(name,))
            for k in base[name]:
                np.testing.assert_allclose(
                    base[name][k][i], other[name][k][i], rtol=0, atol=1e-10
                )
                checked += 1
    # Drop one with literal repeats and compare to the fast weighted operator.
    counts = np.ones(len(a))
    counts[0], counts[1] = 0, 2
    ids = np.repeat(np.arange(len(a)), counts.astype(int))
    design = [pairs(person, ()) for person in z]
    direct = []
    for i in ids:
        x, y = [
            np.vstack(b) for b in zip(*(design[j] for j in ids if j != i), strict=True)
        ]
        tests = []
        for dim in (17, 14):
            w = solve(x, y, dim)
            pred = np.maximum(run(z[i], "B", w), 0) - np.maximum(run(z[i], "A", w), 0)
            actual = a[i, [29, 30, 31, 32], 0] - a[i, [15, 17, 18, 19], 0]
            tests.append(np.abs(pred[:, 0] - actual).mean())
        direct.append(tests)
    weighted = score.resampled(model.statistics(a), a, counts[None])[0]
    np.testing.assert_allclose(
        np.mean(direct, axis=0), weighted, rtol=1e-11, atol=1e-10
    )
    return {
        "forecasts": count,
        "max_abs_below_1e_9": worst < 1e-9,
        "hidden_visit_checks": checked,
        "independent_difference": diff,
        "literal_resample": True,
    }
