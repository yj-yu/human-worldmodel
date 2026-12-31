"""Reconstruct hidden 75 g challenge draws and integrate a conditional collection.

Only measured plasma in mg/dL is accepted. All mass estimates refer to a
specified model calculation with a pretest void. No urine labels here.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

CLOCK = (0, 30, 60, 90, 120)
VISIBLE = {"ends": (0, 4), "t30": (0, 1, 4), "t60": (0, 2, 4), "t90": (0, 3, 4)}
LAMBDA = 0.10
MEAN = 33700 / 139


def _mean_square(a, b, k):
    """Mean (G - k)_+² on a chord, stable near flat segments."""
    lo, hi = np.minimum(a, b) - k, np.maximum(a, b) - k
    x, y = np.maximum(lo, 0.0), np.maximum(hi, 0.0)
    return np.where(
        lo >= 0,
        (x * x + x * y + y * y) / 3,
        y * y * y / (3 * np.where(lo < 0, np.maximum(hi - lo, 1e-100), 1.0)),
    )


def loss(a, b, threshold=190.0, trace=0.03, filtration=120.0):
    """Mean mg/min on a linear segment. Trace is a percentage."""
    high = 2 * MEAN - threshold
    spill = (_mean_square(a, b, threshold) - _mean_square(a, b, high)) / (
        2 * (high - threshold)
    )
    return filtration / 100 * (spill + (trace / 100) * ((a + b) * 0.5 - spill))


def _validate(g, times):
    if (
        times.ndim != 1
        or len(times) < 2
        or times[0] != 0
        or times[-1] != 120
        or not np.isfinite(times).all()
        or np.any(np.diff(times) <= 0)
        or g.ndim == 0
        or g.shape[-1] != len(times)
        or not np.isfinite(g).all()
        or np.min(g) < 0
    ):
        raise ValueError(
            "Expected nonnegative glucose at sorted draws from 0 to 120 minutes"
        )


def mass(
    values, times=CLOCK, *, delay=5, threshold=190.0, trace=0.03, filtration=120.0
):
    """mg delivered by 120, including pre-test inflow already in transit."""
    t = np.asarray(times, float)
    g = np.asarray(values, float)
    _validate(g, t)
    if not (
        0 <= delay <= 120
        and 0 <= threshold < MEAN
        and 0 <= trace <= 100
        and 0 < filtration < np.inf
    ):
        raise ValueError("Invalid collection")
    p = (threshold, trace, filtration)
    value = delay * loss(g[..., 0], g[..., 0], *p)
    for j, dt in enumerate(np.diff(t)):
        span = min(dt, 120 - delay - t[j])
        if span <= 0:
            break
        a, b = g[..., j], g[..., j + 1]
        value += span * loss(a, a + (b - a) * (span / dt), *p)
    return value


def envelope(values, speed, times=CLOCK, *, delay=5):
    """Sharp mass extrema under a nonnegative path and a constant speed cap.

    The clipped observation window can end before a fractional corner.
    A lower cone passing below zero contributes no loss on its flat part.
    """
    t = np.asarray(times, float)
    g = np.asarray(values, float)
    _validate(g, t)
    v = np.broadcast_to(np.asarray(speed, float), g.shape[:-1])
    if (
        not np.isfinite(v).all()
        or np.any(v < 0)
        or not 0 <= delay <= 120
        or np.any(np.abs(np.diff(g, axis=-1)) > np.diff(t) * v[..., None] + 1e-10)
    ):
        raise ValueError("Incompatible slope")
    vsafe = np.where(v > 0, v, 1.0)
    result = []
    for sign in (-1, 1):
        value = delay * loss(g[..., 0], g[..., 0])
        for j, dt in enumerate(np.diff(t)):
            span = min(dt, 120 - delay - t[j])
            if span <= 0:
                break
            a, b = g[..., j], g[..., j + 1]
            turn = np.clip((dt + sign * (b - a) / vsafe) / 2, 0, dt)
            end = (
                turn if sign > 0 else np.where(v > 0, np.minimum(turn, a / vsafe), turn)
            )
            start = (
                turn
                if sign > 0
                else np.where(v > 0, np.maximum(turn, dt - b / vsafe), turn)
            )
            left = np.minimum(span, end)
            right = np.maximum(span - start, 0.0)
            value += left * loss(a, np.maximum(a + sign * left * v, 0.0))
            value += right * loss(
                np.maximum(b + sign * (dt - start) * v, 0.0),
                np.maximum(b + sign * (dt - span) * v, 0.0),
            )
        result.append(value)
    return np.stack(result, axis=-1)


def _observed(values, n):
    g = np.asarray(values, float)
    if (
        g.ndim != 2
        or not len(g)
        or g.shape[-1] != n
        or not np.isfinite(g).all()
        or np.min(g) < 0
    ):
        raise ValueError("Wrong or incomplete draw set")
    return g


def interpolation(index):
    return np.array(
        [np.interp(np.arange(5), index, basis) for basis in np.eye(len(index))]
    )


def _solve(x, r):
    mu = x.mean(0)
    sd = x.std(0)
    sd = np.where(sd > 1e-12, sd, 1.0)
    z = (x - mu) / sd
    intercept = r.mean(0)
    coeff = np.linalg.solve(
        z.T @ z + LAMBDA * len(z) * np.eye(z.shape[1]), z.T @ (r - intercept)
    )
    return mu, sd, intercept, coeff


def product_rule(size, n):
    """Independent standard normals, nodes and probabilities."""
    x, w = np.polynomial.hermite_e.hermegauss(n)
    nodes = np.stack(np.meshgrid(*([x] * size), indexing="ij"), axis=-1).reshape(
        -1, size
    )
    weight = np.prod(np.meshgrid(*([w] * size), indexing="ij"), axis=0).ravel()
    return nodes, weight / weight.sum()


def _quantiles(ms, w):
    order = np.argsort(ms, axis=1)
    cdf = np.cumsum(w[order], axis=1)
    return [
        ms[np.arange(len(ms)), order[np.arange(len(ms)), np.argmax(cdf >= p, axis=1)]]
        for p in (0.05, 0.50, 0.95)
    ]


@dataclass(frozen=True)
class Model:
    key: str
    mean: np.ndarray
    sd: np.ndarray
    offset: np.ndarray
    beta: np.ndarray
    chol: np.ndarray

    @property
    def shown(self):
        return VISIBLE[self.key]

    @property
    def hidden(self):
        return [j for j in range(5) if j not in self.shown]

    def export(self):
        return {
            k: v.tolist() if isinstance(v, np.ndarray) else v
            for k, v in asdict(self).items()
        }

    @classmethod
    def restore(cls, obj):
        return cls(
            obj["key"],
            *(
                np.asarray(obj[k], float)
                for k in ("mean", "sd", "offset", "beta", "chol")
            ),
        )

    def predict(self, visible, n=9):
        """Inputs must contain only observed draws. No truth argument."""
        x = _observed(visible, len(self.shown))
        base = x @ interpolation(self.shown)
        h = self.hidden
        template = base.copy()
        template[:, h] += self.offset
        ridge = template.copy()
        ridge[:, h] += ((x - self.mean) / self.sd) @ self.beta
        paths = {
            "line": base,
            "template": np.maximum(0, template),
            "ridge": np.maximum(0, ridge),
        }
        mg = {k: mass(v) for k, v in paths.items()}
        if n is None:
            return paths, mg
        nodes, weight = product_rule(len(h), n)
        states = np.broadcast_to(ridge[:, None, :], (len(x), len(nodes), 5)).copy()
        states[:, :, h] += nodes @ self.chol.T
        ms = mass(np.maximum(0, states))
        mg["average"] = ms @ weight
        mg["low"], mg["median"], mg["high"] = _quantiles(ms, weight)
        return paths, mg


def train(key, glucose):
    g = _observed(glucose, 5)
    if len(g) < 10:
        raise ValueError("Insufficient histories")
    shown = VISIBLE[key]
    hidden = [j for j in range(5) if j not in shown]
    x = g[:, shown]
    r = (g - x @ interpolation(shown))[:, hidden]
    errors = []
    for j, row in enumerate(x):
        keep = np.arange(len(x)) != j
        mu, sd, offset, beta = _solve(x[keep], r[keep])
        errors.append(r[j] - (offset + (row - mu) / sd @ beta))
    e = np.asarray(errors)
    return Model(key, *_solve(x, r), np.linalg.cholesky(e.T @ e / len(e)))
