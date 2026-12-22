"""Learn log responses to a continuous stride-to-breath command.

RHYTHM_PROTOCOL.md. Omit whole people and commands *before* standardization,
which here consists only of fixed constants. Never substitute a prompted
rate or an observation from the forecast window for an earlier measurement.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from .rhythm_data import Trial
else:
    from rhythm_data import Trial

PENALTY = 0.25
MODES = ("context", "command", "order", "both", "update")
METHODS = (
    "free",
    "target",
    "constant",
    "context",
    "command",
    "order",
    "both",
    "hold",
    "update",
)
WIDTHS = {"context": 4, "command": 6, "order": 5, "both": 7, "update": 7}


@dataclass(frozen=True)
class Batch:
    person: np.ndarray
    order: np.ndarray
    ratio: np.ndarray
    cadence: np.ndarray
    baseline: np.ndarray
    early: np.ndarray
    outcome: np.ndarray


def batch(trials: list[Trial]) -> Batch:
    return Batch(
        np.array([t.subject for t in trials]),
        np.array([t.order for t in trials]),
        np.array([t.ratio for t in trials]),
        np.array([t.free_cadence for t in trials]),
        np.stack([t.free.array() for t in trials]),
        np.stack([t.early.array() for t in trials]),
        np.stack([t.target.array() for t in trials]),
    )


def logs(x):
    return np.log(np.where(x > 0, x, np.nan))


def design(x: Batch, mode: str, channel: int):
    b, q = x.baseline[:, :2].T
    features = [np.ones_like(b), logs(b / 20), logs(q / 20), logs(x.cadence / 100)]
    if mode in ("command", "both", "update"):
        features.extend(
            [logs(x.ratio / 2.5), np.abs(logs(x.cadence / (2 * x.ratio * b)))]
        )
    if mode in ("order", "both"):
        features.append((x.order - 3.5) / 2.5)
    if mode == "update":
        features.append(logs(x.early[:, channel] / x.baseline[:, channel]))
    if mode not in MODES or len(features) != WIDTHS[mode]:
        raise ValueError("Unexpected design")
    return np.column_stack(features)


def fit(a, y, person, train, verify=False):
    mask = train & np.all(np.isfinite(a), axis=1) & np.isfinite(y)
    mat = a[mask]
    z = y[mask]
    group = person[mask]
    _, indices, counts = np.unique(group, return_inverse=True, return_counts=True)
    if not len(group):
        raise ValueError("No eligible training rows")
    w = 1 / counts[indices]
    penalty = PENALTY * np.eye(a.shape[1])
    penalty[0, 0] = 0.0
    estimate = np.linalg.solve(mat.T @ (w[:, None] * mat) + penalty, mat.T @ (w * z))
    if verify:
        # Separate augmented least squares. Group weights via enumeration.
        scale = np.array([np.count_nonzero(group == i) ** (-0.5) for i in group])
        data = np.vstack([scale[:, None] * mat, np.sqrt(penalty)])
        rhs = np.r_[scale * z, np.zeros(a.shape[1])]
        other = np.linalg.lstsq(data, rhs, rcond=None)[0]
        np.testing.assert_allclose(estimate, other, atol=2e-12, rtol=0)
        np.testing.assert_allclose(
            1.0, np.array([w[group == i].sum() for i in np.unique(group)]), atol=1e-14
        )
    return estimate


def coefficients(data: Batch, train, mode, verify=False):
    weights = []
    for j in range(4):
        features = design(data, mode, j)
        response = logs(data.outcome[:, j] / data.baseline[:, j])
        weights.append(fit(features, response, data.person, train, verify))
    return np.stack(weights)


def values(data: Batch, mode, weights):
    p = np.empty_like(data.baseline, dtype=float)
    for j in range(4):
        p[:, j] = data.baseline[:, j] * np.exp(design(data, mode, j) @ weights[j])
    p[:, 4] = p[:, 1] / p[:, 0]
    return p


def folds(data: Batch, scheme="joint"):
    if scheme not in {"joint", "person", "ends"}:
        raise ValueError("Unknown exclusion")
    for i in np.unique(data.person):
        subject = data.person == i
        if scheme == "joint":
            groups = [data.ratio == r for r in np.unique(data.ratio[subject])]
        elif scheme == "person":
            groups = [np.ones_like(subject)]
        else:
            groups = [np.isin(data.ratio, [1.5, 4])]
        for group in groups:
            test = subject & group
            if not test.any():
                continue
            train = ~subject if scheme == "person" else ~(subject | group)
            yield train, test


def forecast(data: Batch, scheme="joint", verify=False):
    out = {k: np.full_like(data.baseline, np.nan, dtype=float) for k in METHODS}
    used = np.zeros_like(data.person)
    target = data.cadence / (2 * data.ratio)
    naive = data.baseline.copy()
    naive[:, 0] = target
    naive[:, 1] = naive[:, 4] * target
    constant = data.baseline.copy()
    constant[:, 0] = target
    constant[:, 4] = constant[:, 1] / target
    for train, test in folds(data, scheme):
        used[test] += 1
        for key, p in zip(
            ("free", "target", "constant", "hold"),
            (data.baseline, naive, constant, data.early),
            strict=True,
        ):
            out[key][test] = p[test]
        for mode in MODES:
            coefs = coefficients(data, train, mode, verify)
            out[mode][test] = values(data, mode, coefs)[test]
    np.testing.assert_array_equal(
        used,
        np.isin(data.ratio, [1.5, 4]).astype(int)
        if scheme == "ends"
        else np.ones_like(used),
    )
    for p in out.values():
        np.testing.assert_allclose(p[:, 0] * p[:, 4], p[:, 1], equal_nan=True)
    return out


def deployment(data: Batch):
    return {
        mode: coefficients(
            data, np.ones(len(data.person), bool), mode, verify=True
        ).tolist()
        for mode in ("context", "command", "update")
    }


def simulation(data: Batch, weights):
    return {k: values(data, k, np.array(w)) for k, w in weights.items()}
