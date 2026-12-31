"""Fixed one-sample plasma reconstruction and one-parameter ratio comparison.

The shared gain is re-estimated after withholding the target. It is a
nuisance scale in a conditional comparison, never a renal calibration.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import sparse_collection as s
else:
    import sparse_collection as s

HIDDEN = (0, 1, 3, 4)
DELTA = 10.0


@dataclass(frozen=True)
class Plasma:
    mean: float
    offset: np.ndarray
    beta: np.ndarray
    chol: np.ndarray

    def predict(self, g):
        g = np.asarray(g, float)
        if not np.isfinite(g).all() or np.any(g < 0):
            raise ValueError("Plasma must be nonnegative")
        p = np.empty((*g.shape, 5))
        p[..., HIDDEN] = self.offset + (g[..., None] - self.mean) * self.beta
        p[..., 2] = g
        return p

    def expected(self, g, n):
        nodes, weights = s.product_rule(4, n)
        dev = nodes @ self.chol.T

        def group(x):
            paths = np.repeat(x[:, None, :], len(weights), axis=1)
            paths[:, :, HIDDEN] += dev
            return s.mass(np.maximum(0, paths)) @ weights

        return np.concatenate(
            [group(x) for x in np.array_split(self.predict(g), max(1, len(g) // 4))]
        )


def train(glucose):
    a = np.asarray(glucose, float)
    if (
        a.ndim != 2
        or a.shape[1] != 5
        or len(a) < 10
        or not np.isfinite(a).all()
        or a.min() <= 0
    ):
        raise ValueError("Need five draws")
    x, y = a[:, 2], a[:, HIDDEN]

    def fit(b, c):
        z = b - b.mean()
        # Standardized univariate ridge reduces to shrinkage by 1/(1+lambda).
        denom = (1 + s.LAMBDA) * (z @ z)
        if denom <= 0:
            raise ValueError("No variation in one-hour values")
        return b.mean(), c.mean(0), z @ (c - c.mean(0)) / denom

    residual = []
    for j in range(len(x)):
        keep = np.arange(len(x)) != j
        mu, offset, beta = fit(x[keep], y[keep])
        residual.append(y[j] - offset - beta * (x[j] - mu))
    e = np.stack(residual)
    return Plasma(*fit(x, y), np.linalg.cholesky(e.T @ e / len(e)))


def gain_prediction(shape, y, exclude=None):
    """One nonnegative LAD multiplier per held-out response, vectorized over perturbations."""
    shape, y = np.asarray(shape, float), np.asarray(y, float)
    if (
        shape.shape != y.shape
        or y.ndim < 1
        or y.shape[-1] < 2
        or not np.isfinite(shape).all()
        or not np.isfinite(y).all()
        or y.min() < 0
        or shape.min() < 0
    ):
        raise ValueError("Invalid response data")
    n = shape.shape[-1]
    keep = ~np.eye(n, dtype=bool) if exclude is None else ~np.asarray(exclude, bool)
    if keep.shape != (n, n) or keep.diagonal().any():
        raise ValueError("Never train on target")
    ratios = np.divide(y, shape, out=np.zeros_like(y), where=shape > 0)
    order = np.argsort(ratios, axis=-1)
    weights = np.take_along_axis(shape, order, axis=-1)[..., None, :]
    # mask in ordered training position, independent of tied ratio order
    weights = weights * np.take_along_axis(
        keep.reshape((1,) * (y.ndim - 1) + (n, n)), order[..., None, :], axis=-1
    )
    cumulative = np.cumsum(weights, axis=-1)
    median = np.argmax(cumulative * 2 >= cumulative[..., -1:], axis=-1)
    gain = np.take_along_axis(
        np.take_along_axis(ratios, order, axis=-1), median, axis=-1
    )
    return shape * np.where(cumulative[..., -1] > 0, gain, 0.0)


def nearest(x, y, g):
    d = abs(x - g)
    return np.median(y[d <= np.partition(d, 4)[4]])


def monotone(x, y, g):
    nodes, idx, n = np.unique(x, return_inverse=True, return_counts=True)
    totals = np.bincount(idx, weights=y)
    blocks = []
    for size, total in zip(n, totals, strict=True):
        blocks.append([total, size, 1])
        while len(blocks) > 1:
            a, b = blocks[-2:]
            if a[0] / a[1] <= b[0] / b[1]:
                break
            blocks[-2:] = [[s1 + s2 for s1, s2 in zip(a, b, strict=True)]]
    fitted = np.repeat([v / w for v, w, _ in blocks], [c for _, _, c in blocks])
    return np.interp(g, nodes, fitted)


def local(fn, x, y):
    return np.array([fn(np.delete(x, j), np.delete(y, j), g) for j, g in enumerate(x)])


def predict(m, g, y):
    paths = np.maximum(0, m.predict(g))
    shapes = {
        "constant": np.ones_like(g),
        "plasma": g,
        "over160": np.maximum(0, g - 160),
        "over190": np.maximum(0, g - 190),
        "renal": s.mass(paths),
        "h171": s.mass(paths, threshold=171),
        "r012": s.mass(paths, trace=0.12),
        "expected": m.expected(g, 9),
        "expected15": m.expected(g, 15),
    }
    return {k: gain_prediction(shape, y) for k, shape in shapes.items()} | {
        "neighbors": local(nearest, g, y),
        "isotonic": local(monotone, g, y),
    }
