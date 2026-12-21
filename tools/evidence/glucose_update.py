"""Learn a finite prior over conserved oral trajectories and reweight it.

This experiment uses changes in plasma glucose since drink onset. No
measurement is treated as a new intake or used to replace a hidden mass.
See GLUCOSE_UPDATE_PROTOCOL.md for the scope and fixed design.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import optimize, special

if __package__:
    from . import glucose_transit_model as transit
else:
    import glucose_transit_model as transit

NOISE = 15.0
INTERCEPT = np.array([0, 3, 6, 9, 12, 13])
SCALES = np.array([1.2, 1.2, 0.35, 0.35, 0.7, 0.25])
TIMES = transit.TIMES
HISTORY = transit.settings()


@dataclass(frozen=True)
class Prior:
    """Only aggregate parameters are retained, never fitted visits."""

    center: np.ndarray
    points: np.ndarray
    evaluations: int
    clipped: int

    def predict(self, design=HISTORY):
        """Return history × hypothesis × (rate, glucose) × minute."""
        out = np.stack(
            [transit.evaluate(theta, design) for theta in self.points], axis=1
        )
        if not np.isfinite(out).all():
            raise ValueError("Nonfinite predictions")
        return out

    def conservation(self, design=HISTORY):
        """Compare the integrated rate to that leaving the delay pools."""
        intake = np.r_[0, np.cumsum(transit.DRINK)]
        maximum = 0.0
        for theta in self.points:
            a = special.expit(np.log(4) + theta[12])
            first, last, log_k, log_h = theta[:12].reshape(4, 3) @ design.T
            if (np.exp(log_k) * 0.03 >= 1).any() or (np.exp(log_h) * 0.018 >= 1).any():
                raise ValueError("Unstable response")
            mix = special.softmax(
                np.stack((first, np.zeros_like(last), last)), axis=0
            ).T
            retained = mix @ transit.MASS
            rate = transit.evaluate(theta, design)[:, 0, :]
            appeared = np.zeros_like(rate)
            appeared[:, 1:] = np.cumsum(rate[:, :-1], axis=1)
            unassigned = (intake - retained) * (1 - a)
            if not (
                (np.diff(appeared, axis=-1) >= 0).all()
                and (appeared <= 75 + 1e-8).all()
                and (unassigned >= -1e-8).all()
                and (retained >= 0).all()
            ):
                raise ValueError("Invalid mass")
            maximum = max(
                maximum,
                float(np.max(np.abs(intake - retained - unassigned - appeared))),
            )
        if not maximum < 1e-8:
            raise ValueError("Mass imbalance")
        return maximum


def coordinates(method):
    if method == "joint":
        return np.arange(6), np.array([0, 1])
    if method == "glucose":
        return np.array([0, 1, 2, 3, 5]), np.array([1])
    raise ValueError("Unknown ensemble")


def objective(z, center, history, visit, method):
    """Residual and analytic Jacobian for one training visit."""
    dims, channels = coordinates(method)
    active = INTERCEPT[dims]
    params = center.copy()
    params[active] += SCALES[dims] * z
    curve, jac = transit.evaluate(params, history[None], gradient=True)
    norm = np.array([0.2, 25])[channels, None] * np.sqrt(len(TIMES))
    diff = (curve[0, channels, :][:, TIMES] - visit[channels]) / norm
    deriv = (
        jac[0, channels, :, :][:, TIMES, :][:, :, active]
        * SCALES[dims]
        / norm[..., None]
    )
    return (
        np.r_[diff.ravel(), 0.2 * z],
        np.vstack((deriv.reshape(-1, len(z)), 0.2 * np.eye(len(z)))),
    )


def moment_points(offsets):
    """Match two empirical moments with 2d points before clipping."""
    if offsets.ndim != 2 or len(offsets) < 2 or not np.isfinite(offsets).all():
        raise ValueError("Expected a finite matrix of offsets")
    m = offsets.mean(axis=0)
    cov = np.cov(offsets.T, ddof=1)
    values, basis = np.linalg.eigh(cov)
    root = (basis * np.sqrt(np.maximum(values, 0.0))) @ basis.T
    shifts = np.sqrt(len(m)) * root.T
    return m + np.vstack([shifts, -shifts])


def train(obs, method):
    """Fit the center and spread using training people only."""
    dims, _ = coordinates(method)
    means = transit.training(obs)
    central = transit.fit(means, method)
    center = central.theta
    max_iter = max(central.evaluations)
    offsets = []
    for person in obs:
        for visit, history in zip(person, HISTORY[:3], strict=True):
            args = (center, history, visit, method)
            result = optimize.least_squares(
                lambda z, *a: objective(z, *a)[0],
                np.zeros(len(dims)),
                jac=lambda z, *a: objective(z, *a)[1],
                args=args,
                bounds=(-2.0, 2.0),
                gtol=1e-9,
                ftol=1e-9,
                xtol=1e-9,
                max_nfev=800,
            )
            if not result.success or not np.isfinite(result.x).all():
                raise RuntimeError(result.message)
            max_iter = max(max_iter, result.nfev)
            offsets.append(result.x)
    raw = moment_points(np.stack(offsets))
    zs = raw.clip(-2, 2)
    points = np.repeat(center[None, :], len(zs), axis=0)
    points[:, INTERCEPT[dims]] += zs * SCALES[dims]
    return Prior(center, points, max_iter, int(np.sum(raw != zs)))


def weights(curves, times, readings, noise=NOISE):
    """All supplied readings must be known at the forecast origin.

    curves are K × 2 × 121 for one history. A batch of independent
    observations can use the same set of hypotheses.
    """
    times = np.asarray(times, dtype=float)
    y = np.asarray(readings, dtype=float)
    if (
        curves.ndim != 3
        or curves.shape[1:] != (2, 121)
        or not len(curves)
        or times.ndim != 1
        or y.ndim not in (1, 2)
        or len(times) != y.shape[-1]
        or not np.isfinite(y).all()
        or (np.abs(y) > 1000).any()
        or not np.isfinite(noise)
        or not 1 <= noise <= 1000
        or not np.isin(times, np.arange(1, 121)).all()
        or not (np.diff(times) > 0).all()
    ):
        raise ValueError("Expected sorted, distinct glucose readings")
    errors = (curves[:, 1, :][:, times.astype(int)] - y[..., None, :]) / noise
    if not np.isfinite(errors).all():
        raise ValueError("Invalid past predictions")
    return special.softmax(-0.5 * np.square(errors).sum(axis=-1), axis=-1)


def forecast(curves, times=(), readings=(), noise=NOISE):
    w = weights(curves, times, readings, noise)
    return np.einsum("...k,krt->...rt", w, curves)


@dataclass(frozen=True)
class Linear:
    means: np.ndarray
    covariance: np.ndarray

    def predict(self, history, times, observations):
        """A regularized linear baseline with no mass constraint."""
        means = self.means[history]
        if not np.isin(times, TIMES).all():
            raise ValueError("Observation outside training grid")
        indices = np.searchsorted(TIMES, times)
        pivots = len(TIMES) + indices
        features = np.asarray(observations) - means[1, indices]
        transform = np.linalg.solve(
            self.covariance[np.ix_(pivots, pivots)] + NOISE**2 * np.eye(len(times)),
            self.covariance[pivots],
        )
        return means + (features @ transform).reshape(
            (*features.shape[:-1], *means.shape)
        )


def linear(obs):
    means = transit.training(obs)
    residuals = (obs - means).reshape(-1, means.shape[-2] * means.shape[-1])
    covariance = residuals.T @ residuals / (len(residuals) - 3)
    external = np.stack([means.mean(axis=0), means[0] + means[1] - means[2]])
    return Linear(np.concatenate((means, external)), covariance)
