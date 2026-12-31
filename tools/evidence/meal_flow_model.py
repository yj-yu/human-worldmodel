"""Retrospective, group-level meal hemodynamics. See MEAL_FLOW_PLAN.md.

The plot inputs are approximate changes from baseline. No participant data.
The prediction function has no access to any of the comparison measurements.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

PLAN = "fc02ee7b2d800a3dcca9da3364311ffb9a9793cd"
PARAMS = np.array([(3.0, 25.0), (12.0, 75.0), (25.0, 155.0)])
PENALTY = 0.03
BASIS_DOSE = 500.0
OUTPUTS = ("hr", "q", "sma")
UNITS = ("bpm", "L/min", "mL/min")
MEALS = ("1MJ", "2MJ", "3MJ", "rice", "glucose")
STUDIES = ("Sidery", "Hlebowicz", "Nurnberger")
SCHEDULE = (15, 30, 60, 90, 120)

# Sidery & Macdonald (1994), PMID 8031733. Figs 1a, 1b, 3a. Approximate
# changes for open circle, triangle, filled circle, read at symbol centers.
PULSE = [
    [1.1, 3.4, 2.3, 3.6, 1.8],
    [5.6, 6.0, 7.3, 8.1, 7.2],
    [9.1, 10.7, 9.4, 9.4, 8.0],
]
OUTPUT = [
    [1.60, 0.76, 0.43, 0.67, 0.21],
    [1.07, 1.00, 0.72, 1.16, 0.50],
    [1.98, 2.15, 2.13, 2.10, 1.74],
]
GUT = [
    [275, 260, 60, 0, -10],
    [255, 325, 380, 165, 115],
    [800, 555, 470, 470, 415],
]
# Hlebowicz et al. (2011), PMID 21429209, Fig 4. Fasting, 30, 110 min.
RICE = ([60.0, 64.0, 60.0], [3.91, 5.06, 4.11])
# Nürnberger et al. (2003), PMID 12890290, Fig 2 upper panel. Pooled
# changes by number of participants in each stratum, already baseline adjusted.
GLUCOSE = np.average(
    [[1.01, 1.06, 0.77, 0.60, 0.51], [1.34, 1.37, 1.18, 0.49, 0.22]],
    weights=[10, 12],
    axis=0,
)


def kernel(age):
    """Shape (..., 3). All response is strictly downstream of intake."""
    a, b = PARAMS.T
    t = np.maximum(np.asarray(age, float)[..., None], 0)
    t_peak = a * np.log1p(b / a)
    return (-np.expm1(-t / a) / -np.expm1(-t_peak / a)) * np.exp((t_peak - t) / b)


def design(kcal, minute, duration, *, blind=False):
    """Whole-dose amplitude times the mean response over time of ingestion.

    minute is time from start, possibly a vector. Zero duration means bolus.
    """
    if not np.isfinite(kcal) or kcal < 0 or int(duration) != duration or duration < 0:
        raise ValueError("Nonnegative energy and whole minutes required")
    if not np.all(np.isfinite(minute)):
        raise ValueError("Finite sample time required")
    offsets = np.arange(duration) + 0.5 if duration else np.zeros(1)
    base = kernel(np.asarray(minute)[..., None] - offsets).mean(axis=-2)
    if blind:
        return base
    x = kcal / BASIS_DOSE
    return np.concatenate((x * base, x * x * base[..., -1:]), axis=-1)


@dataclass(frozen=True)
class Observation:
    study: str
    meal: str
    kcal: float
    duration: int
    minute: int
    window: int
    value: float

    def basis(self, blind):
        t = self.minute
        sample = t - np.arange(self.window) - 0.5 if self.window else [t]
        return design(self.kcal, sample, self.duration, blind=blind).mean(axis=0)


def observations(*, eat=15, interval=True, late=110):
    rows = {key: [] for key in OUTPUTS}
    for meal in range(3):
        kcal = (meal + 1) * 1000 / 4.184
        for source, key in zip((PULSE, OUTPUT, GUT), OUTPUTS, strict=True):
            for i, (t, value) in enumerate(zip(SCHEDULE, source[meal], strict=True)):
                window = (
                    t - (SCHEDULE[i - 1] if i else 0) if interval and key == "hr" else 0
                )
                rows[key].append(
                    Observation(
                        STUDIES[0], MEALS[meal], kcal, eat, t + eat, window, value
                    )
                )
    for key, values in zip(OUTPUTS[:2], RICE, strict=True):
        for t, y in zip((30, late), values[1:], strict=True):
            rows[key].append(
                Observation(STUDIES[1], MEALS[3], 330, 5, t, 0, y - values[0])
            )
    for t, y in zip(SCHEDULE, GLUCOSE, strict=True):
        rows["q"].append(Observation(STUDIES[2], MEALS[4], 300, 5, t + 5, 0, y))
    return rows


def weights(rows):
    counts = {}
    for row in rows:
        meals = counts.setdefault(row.study, {})
        meals[row.meal] = meals.get(row.meal, 0) + 1
    return np.array(
        [
            1 / (len(counts) * len(counts[r.study]) * counts[r.study][r.meal])
            for r in rows
        ]
    )


def regress(x, y, w):
    # There are at most four slopes. Enumerating the possible nonzero
    # columns is exact for a strictly convex quadratic on this orthant.
    size = x.shape[1]
    lhs = x.T @ (w[:, None] * x) + PENALTY * np.eye(size)
    rhs = x.T @ (w * y)
    solution = np.linalg.solve(lhs, rhs)
    if (solution >= 0).all():
        return solution
    best = np.zeros(size)
    value = 0.0
    for mask in range(1, (1 << size) - 1):
        idx = np.flatnonzero((mask >> np.arange(size)) & 1)
        b = np.linalg.solve(lhs[np.ix_(idx, idx)], rhs[idx])
        gain = b @ rhs[idx]
        if (b >= 0).all() and gain > value:
            best.fill(0.0)
            best[idx] = b
            value = gain
    return best


def dataset(rows, blind):
    return (
        np.array([r.basis(blind) for r in rows]),
        np.array([r.value for r in rows]),
        weights(rows),
    )


def fit(data=None, *, blind=False):
    if data is None:
        data = observations()
    return np.array([regress(*dataset(data[k], blind)) for k in OUTPUTS])


def predict(beta, kcal, minute, duration=0):
    if beta.shape not in ((3, 3), (3, 4)):
        raise ValueError("Expected three outputs and three or four terms")
    return design(kcal, minute, duration, blind=beta.shape[1] == 3) @ beta.T
