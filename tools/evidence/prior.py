"""Paired IV and oral challenge model. The only exported state is group-level.

Observing another assay is a Gaussian conditioning step. The dynamics between
these observations are unknown. In particular, a curve is not an action effect.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_data as source
else:
    import challenge_data as source

PROTOCOL = "e0031282570b138efa16b60a0da00de821aadc3d"
ORAL = (0, 30, 60, 90, 120)
IV = (-10, -5, -1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 22, 24, 27, 30)
LEVELS = (
    "oral",
    "fasting",
    "prior",
    "early",
    "late",
    "iv_glucose",
    "iv_insulin",
    "average",
)
LAMBDA = 0.2
Z80 = 1.2815515655446004
NAMES = (
    "oral_g0",
    "oral_li0",
    "iv_g0",
    "iv_li0",
    "early_dg",
    "early_dli",
    "late_dg",
    "late_dli",
) + tuple(f"oral_{key}{t}" for t in ORAL[1:] for key in ("dg", "dli"))


def require_levels(values):
    if not np.isfinite(values).all() or np.any(
        (values < [20, 0]) | (values > [650, 5000])
    ):
        raise ValueError("Review assay ranges")


def transform(values):
    out = np.array(values, dtype=np.float64, copy=True)
    require_levels(out)
    out[..., 1] = np.log1p(out[..., 1])
    return out


def natural(levels):
    out = np.array(levels, dtype=np.float64, copy=True)
    with np.errstate(over="raise", invalid="raise"):
        out[..., 1] = np.expm1(out[..., 1])
    if not np.isfinite(out).all():
        raise ValueError("Invalid prediction")
    return out


def phase(values, times):
    """Trapezoidal interval mean, in the working scale of each channel."""
    dt = np.diff(times).astype(float)
    if len(times) != values.shape[-2] or len(dt) < 1 or np.any(dt <= 0):
        raise ValueError("Check IV times")
    return (
        (values[..., 1:, :] + values[..., :-1, :]) * (dt[:, None] / (2 * dt.sum()))
    ).sum(-2)


def iv_state(iv):
    if iv.shape[-2:] != (len(IV), 2):
        raise ValueError("Expected 18 pairs of IV draws")
    z = transform(iv)
    base = z[..., :3, :].mean(axis=-2)
    x = z - base[..., None, :]
    mid = IV.index(10)
    return np.concatenate(
        [
            base,
            phase(x[..., 3 : mid + 1, :], IV[3 : mid + 1]),
            phase(x[..., mid:, :], IV[mid:]),
        ],
        axis=-1,
    )


@dataclass(frozen=True)
class Visits:
    iv: np.ndarray
    oral: np.ndarray
    filtration: np.ndarray

    def __post_init__(self):
        n = len(self.iv)
        if (
            self.iv.shape != (n, len(IV), 2)
            or self.oral.shape != (n, len(ORAL), 2)
            or self.filtration.shape != (n,)
        ):
            raise ValueError("Misaligned visits")
        require_levels(self.iv)
        require_levels(self.oral)

    def __len__(self):
        return len(self.iv)

    def features(self):
        z = transform(self.oral)
        deviations = (z[:, 1:] - z[:, :1]).reshape(len(z), 8)
        return np.column_stack([z[:, 0], iv_state(self.iv), deviations])


def load(root: Path):
    blob = source.external_bytes(root)
    columns = (
        ["patient", "gfr_comb"]
        + [f"{k}.{t}" for t in ORAL for k in ("og", "oi")]
        + [f"{k}.{str(t).replace('-', '.')}" for t in IV for k in ("g", "i")]
    )
    x = source.materialize(blob, 2, columns, "NA")
    if x.shape != (99, 48) or not np.isfinite(x[:, 0]).all() or len(set(x[:, 0])) != 99:
        raise ValueError("Unexpected number of records")
    ok = np.isfinite(x[:, 2:]).all(1)
    keep = x[ok]
    visits = Visits(
        keep[:, 12:].reshape(-1, len(IV), 2),
        keep[:, 2:12].reshape(-1, len(ORAL), 2),
        keep[:, 1],
    )
    # The primary eligibility does not depend on filtration.
    if len(visits) < 30:
        raise ValueError("Feasibility only")
    base, groups = source.external(root)
    if (
        len(visits) != 95
        or not np.array_equal(base, visits.oral)
        or not np.array_equal(groups, visits.filtration < 60)
    ):
        raise ValueError("Check study versions and visit pairing")
    return visits


def design(features, level, cut, filtration=None):
    """Leading columns are disclosed. The remaining columns are targets."""
    if (
        level not in LEVELS
        or cut not in (0, 1, 2, 3)
        or features.ndim != 2
        or features.shape[1] != len(NAMES)
    ):
        raise ValueError("Unsupported view")
    history = [features[:, :2]]
    if level != "oral":
        history.append(features[:, 2:4])
    extra = {
        "prior": [4, 5, 6, 7],
        "early": [4, 5],
        "late": [6, 7],
        "iv_glucose": [4, 6],
        "iv_insulin": [5, 7],
    }
    if level in extra:
        history.append(features[:, extra[level]])
    elif level == "average":
        history.append((2 * features[:, 4:6] + 5 * features[:, 6:8]) / 7)
    if filtration is not None:
        if filtration.shape != (len(features),) or not np.isfinite(filtration).all():
            raise ValueError("Missing filtration")
        history.append(filtration[:, None])
    split = 8 + 2 * cut
    if cut:
        history.append(features[:, 8:split])
    lead = np.column_stack(history)
    return np.column_stack((lead, features[:, split:])), lead.shape[1]


def moments(x, weights):
    """Independent weighted fits, one row per test subject and bootstrap draw."""
    if x.ndim != 2 or not np.isfinite(x).all() or weights.shape[-1] != len(x):
        raise ValueError("Input shape")
    if (
        not np.isfinite(weights).all()
        or weights.min() < 0
        or np.any(weights.sum(-1) <= 0)
    ):
        raise ValueError("Empty or invalid training set")
    d = x.shape[1]
    w = weights / weights.sum(axis=-1, keepdims=True)
    mean = w @ x
    outer = (x[:, :, None] * x[:, None, :]).reshape(len(x), -1)
    cov = (w @ outer).reshape((*mean.shape, d)) - mean[..., None] * mean[..., None, :]
    return mean, cov


def regularize(cov, ridge=LAMBDA):
    variance = np.diagonal(cov, axis1=-2, axis2=-1)
    if (
        not np.isfinite(ridge)
        or ridge <= 0
        or not np.isfinite(cov).all()
        or np.any(variance <= 0)
    ):
        raise ValueError("Check shrinkage or training variance")
    return cov + (ridge * variance[..., None, :]) * np.eye(cov.shape[-1])


def condition(mean, cov, observed):
    """Schur complement of all measured coordinates, supplied first.

    The right hand sides are held-out measurements. Future coordinates
    are deliberately absent from that argument.
    """
    width = observed.shape[-1]
    if not 0 < width < mean.shape[-1] or not np.isfinite(observed).all():
        raise ValueError("Check observed columns")
    cross = cov[..., :width, width:]
    coef = np.linalg.solve(cov[..., :width, :width], cross)
    delta = observed - mean[..., :width]
    result = mean[..., width:] + np.sum(delta[..., None] * coef, axis=-2)
    remaining = cov[..., width:, width:] - cross.swapaxes(-1, -2) @ coef
    return result, remaining


def forecast(z, width, counts=None, ridge=LAMBDA):
    """Never train on any copy of the participant being scored."""
    n = len(z)
    if counts is None:
        counts = np.ones(n)
    if counts.shape[-1] != n:
        raise ValueError("Participant counts")
    train = counts[..., None, :] * (1 - np.eye(n))
    mean, cov = moments(z, train)
    estimate, residual = condition(mean, regularize(cov, ridge), z[:, :width])
    mu = estimate.reshape((*estimate.shape[:-1], -1, 2)) + z[:, None, :2]
    deviation = np.sqrt(np.diagonal(residual, axis1=-2, axis2=-1)[..., ::2])
    return natural(mu), Z80 * deviation


def forward(features, level, cut, counts=None, ridge=LAMBDA, filtration=None):
    return forecast(
        *design(features, level, cut, filtration), counts=counts, ridge=ridge
    )
