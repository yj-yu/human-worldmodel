"""Conservative multi-rate transit and an effective concentration response.

See TRANSIT_PROTOCOL.md. Initial glucose change and delayed feedback are
zero. No insulin or glucose samples reset the state during prediction.
All study time points are integers in minutes. This is a 75 g drink task.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import optimize, signal, special

TIMES = np.arange(10, 121, 10)
CHANNELS = 4.0 / np.array([25.0, 72.0, 130.0])
METHODS = ("glucose", "first", "joint")
# b and e are accumulated until the drink begins. Zero exposure to
# both is the separate Stanford task, absent from all Bath 608 fits.
ARMS = ("BR", "FE", "BE", "FR")


def history(carbs, watts):
    carbs = np.asarray(carbs, dtype=float)
    watts = np.asarray(watts, dtype=float)
    if carbs.shape != watts.shape or carbs.ndim != 1:
        raise ValueError("Expected aligned one-minute inputs")
    if (
        not (np.isfinite(carbs).all() and np.isfinite(watts).all())
        or (carbs < 0).any()
        or (watts < 0).any()
    ):
        raise ValueError("Invalid exposure")
    age = np.arange(len(carbs) - 1, -1, -1)
    return np.array(
        [1.0, np.exp(-age / 180) @ carbs / 25, np.exp(-age / 60) @ watts / 6000]
    )


def settings():
    meal = np.r_[np.full(10, 6.5), np.zeros(170)]
    cycle = np.r_[np.zeros(120), np.full(60, 160.0)]
    return np.stack(
        [history(meal * int(key[0] == "B"), cycle * int(key[1] == "E")) for key in ARMS]
    )


def pathways(intake):
    """Impulse distribution of each four-pool channel before mixing.

    At t, the sample rate is the outflow over [t,t+1). There are N+1
    sample rates but N inputs and N intervals of mass transport.
    """
    u = np.asarray(intake, dtype=float)
    if u.ndim != 1 or not np.isfinite(u).all() or (u < 0).any():
        raise ValueError("Invalid drink")
    pools = np.zeros((3, 4))
    rates = np.zeros((3, len(u) + 1))
    mass = np.zeros_like(rates)
    for t, x in enumerate(u):
        flow = CHANNELS[:, None] * pools
        pools -= flow
        pools[:, 1:] += flow[:, :-1]
        pools[:, 0] += x
        rates[:, t + 1] = CHANNELS * pools[:, -1]
        mass[:, t + 1] = pools.sum(axis=1)
    return rates, mass


DRINK = np.r_[np.full(5, 15.0), np.zeros(115)]
BASIS, MASS = pathways(DRINK)


def response(forcing, k, h):
    """Eliminate z from the two linear updates and filter on the last axis.

    g[t+1]=(1-k)g[t]-h*z[t]+forcing[t], z[t+1]=.96*z[t]+.04*g[t].
    The direct browser implementation updates both states instead.
    """
    return signal.lfilter(
        [0.0, 1.0, -0.96], [1.0, k - 1.96, 0.96 * (1.0 - k) + 0.04 * h], forcing
    )


def evaluate(theta, design, *, gradient=False, basis=BASIS, scale=1.0):
    """Return arm × endpoint (rate, glucose) × minute [× parameter]."""
    d = np.asarray(design)
    theta = np.asarray(theta)
    width = d.shape[1]
    if (
        width not in (1, 3)
        or theta.shape != (4 * width + 2,)
        or not np.isfinite(theta).all()
    ):
        raise ValueError("Invalid fit dimension")
    pred = d @ theta[:-2].reshape(4, width).T
    logit1, logit3, log_k, log_h = pred.T
    a = scale * special.expit(np.log(4.0) + theta[-2])
    volume = 1.88 * np.exp(theta[-1]) * scale
    if not 0 < a <= 1 or not volume > 0:
        raise ValueError("Scale outside the available mass")
    weights = special.softmax(
        np.stack((logit1, np.zeros_like(logit1), logit3), axis=1), axis=1
    )
    k = 0.03 * np.exp(log_k)
    h = 0.018 * np.exp(log_h)
    rate = a * (weights @ basis)
    c = 1000 / (76 * volume)
    g = np.stack(
        [response(c * rv, kv, hv) for rv, kv, hv in zip(rate, k, h, strict=True)]
    )
    values = np.stack((rate, g), axis=1)
    if not gradient:
        return values
    if scale != 1:
        raise ValueError("Derivatives assume unit scale")
    z = signal.lfilter([0.0, 0.04], [1.0, -0.96], g)
    jac = np.zeros((*values.shape, len(theta)))
    for i, row in enumerate(d):
        dr = jac[i, 0]
        # Softmax derivative in the two free transit coordinates.
        for j, ch in enumerate((0, 2)):
            diff = weights[i, ch] * (a * basis[ch] - rate[i])
            dr[:, j * width : (j + 1) * width] = diff[:, None] * row
        dr[:, -2] = (1 - a) * rate[i]
        # Sensitivities propagate with the same delayed linear filter.
        force = c * dr
        force[:, 2 * width : 3 * width] -= k[i] * g[i, :, None] * row
        force[:, 3 * width : 4 * width] -= h[i] * z[i, :, None] * row
        force[:, -1] -= c * rate[i]
        jac[i, 1] = response(force.T, k[i], h[i]).T
    return values, jac


@dataclass(frozen=True)
class Fit:
    theta: np.ndarray
    evaluations: tuple[int, ...]

    def predict(self, design):
        return evaluate(self.theta, design[:, : self.width])

    @property
    def width(self):
        return (len(self.theta) - 2) // 4

    def encode(self):
        return self.theta.tolist()


def targets(theta, design, means, outcomes, active, penalty):
    values, deriv = evaluate(theta, design, gradient=True)
    scale = np.array([0.20, 25.0])[list(outcomes)]
    norm = scale[None, :, None] * np.sqrt(len(design) * len(TIMES))
    residual = (values[:, outcomes][:, :, TIMES] - means[:, outcomes]) / norm
    slope = deriv[:, outcomes][:, :, TIMES][:, :, :, active] / norm[:, :, :, None]
    return (
        np.r_[residual.ravel(), penalty[active] * theta[active]],
        np.vstack((slope.reshape(-1, len(active)), np.diag(penalty[active]))),
    )


def fit(means, method, *, pooled=False):
    if method not in METHODS:
        raise ValueError("Unknown target")
    if means.shape != (3, 2, len(TIMES)) or not np.isfinite(means).all():
        raise ValueError("Expected training means for three histories")
    design = settings()[:3, : 1 if pooled else 3]
    w = design.shape[1]
    point = np.zeros(4 * w + 2)
    idx = np.arange(len(point))
    # Four rows (two weight logits, short and delayed response), v, q.
    slopes = (idx < 4 * w) & (idx % w != 0)
    penalty = np.sqrt(np.where(slopes, 0.02, 0.002))
    limits = np.where(idx < 2 * w, 4.0, np.where(slopes, 0.55, 1.0))
    limits[-2:] = [4.0, np.log(2.0)]
    if method == "glucose":
        blocks = [((1,), np.r_[idx[:-2], idx[-1]])]
    elif method == "first":
        blocks = [
            ((0,), np.r_[idx[: 2 * w], idx[-2]]),
            ((1,), np.r_[idx[2 * w : -2], idx[-1]]),
        ]
    else:
        blocks = [((0, 1), idx)]
    evaluations = []
    for selection, indices in blocks:

        def block(x, outcomes=selection, active=indices):
            coords = point.copy()
            coords[active] = x
            return targets(coords, design, means, outcomes, active, penalty)

        lim = limits[indices]
        result = optimize.least_squares(
            lambda x, fun=block: fun(x)[0],
            point[indices],
            jac=lambda x, fun=block: fun(x)[1],
            bounds=(-lim, lim),
            ftol=1e-9,
            xtol=1e-9,
            gtol=1e-9,
            max_nfev=800,
        )
        if not result.success or not np.isfinite(result.x).all():
            raise RuntimeError(str(result.message))
        point[indices] = result.x
        evaluations.append(result.nfev)
    return Fit(point, tuple(evaluations))


def training(observed, hold=None):
    """Aggregate after excluding all three visits of the held participant."""
    if observed.ndim != 4 or observed.shape[1:] != (3, 2, len(TIMES)):
        raise ValueError("Expected person by visit by outcome by time")
    if hold is not None:
        if not 0 <= hold < len(observed):
            raise ValueError("Holdout is not a participant index")
        observed = np.delete(observed, hold, axis=0)
    if len(observed) < 2 or not np.isfinite(observed).all():
        raise ValueError("Insufficient complete training participants")
    return observed.mean(axis=0)


def models(means):
    return {
        ("pooled_" if pooled else "") + method: fit(means, method, pooled=pooled)
        for pooled in (True, False)
        for method in METHODS
    }
