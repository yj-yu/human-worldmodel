"""Fit absolute loss either to a meal or to an action difference.
The group references and update weights exclude each test person.
"""

from __future__ import annotations

from dataclasses import dataclass, replace

import numpy as np

if __package__:
    from . import meal_repeats as repeat
else:
    import meal_repeats as repeat

TASKS = ("meal", "contrast", "sharedError")
SLOPES = ("fitMeal", "fitContrast")
SEED = 20261224
REWEIGHT = 20261225
EPS = 1e-10
N = 10000


@dataclass(frozen=True)
class Pairs:
    pool: np.ndarray  # all ID, recipe, sample
    owner: np.ndarray  # pair
    foods: np.ndarray  # pair, food
    history: np.ndarray  # pair, food, device, sample
    outcome: np.ndarray  # pair, food, device, sample

    def __post_init__(self):
        n = len(self.owner)
        if (
            self.pool.ndim != 3
            or self.history.ndim != 4
            or self.history.shape != self.outcome.shape
            or self.history.shape[2] not in (1, 2)
            or not self.history.shape[3]
            or not np.issubdtype(self.owner.dtype, np.integer)
            or not np.issubdtype(self.foods.dtype, np.integer)
            or not n
            or self.foods.shape != (n, 2)
            or self.history.shape[:2] != (n, 2)
            or self.history.shape[-1] != self.pool.shape[-1]
            or self.owner.shape != (n,)
            or self.owner.min() < 0
            or self.owner.max() >= len(self.pool)
            or self.foods.min() < 0
            or self.foods.max() >= self.pool.shape[1]
            or (self.foods[:, 0] == self.foods[:, 1]).any()
        ):
            raise ValueError("Invalid pairs")
        if not (
            np.isfinite(self.history).all()
            and np.isfinite(self.outcome).all()
            and (
                np.isfinite(self.pool).all(axis=2) | np.isnan(self.pool).all(axis=2)
            ).all()
        ):
            raise ValueError("Incomplete observations")

    def exclude(self, i):
        """Completely remove one ID, including all reference contributions."""
        if i not in range(len(self.pool)):
            raise IndexError("Unknown participant")
        use = self.owner != i
        ids = self.owner[use]
        return Pairs(
            np.delete(self.pool, i, axis=0),
            ids - (ids > i),
            self.foods[use],
            self.history[use],
            self.outcome[use],
        )

    def crossed(self):
        if self.history.shape[2] != 2:
            raise ValueError("Two simultaneous devices required")
        return replace(self, outcome=self.outcome[:, :, ::-1])

    def vote(self):
        count = np.bincount(self.owner)
        return 1 / (count[self.owner] * np.count_nonzero(count))


def plain(x, *, rice=False):
    repeat.validate(x)
    eligible = [
        (i, pair)
        for i, person in enumerate(x)
        for pair in repeat.contrasts(person, rice=rice)
    ]
    if not eligible:
        raise ValueError("No usable repeated pairs")
    ids, foods = map(np.asarray, zip(*eligible, strict=True))
    n = np.isfinite(x[..., 0]).sum(axis=2)
    pool = np.nansum(x, axis=2) / np.maximum(n, 1)[..., None]
    pool[n == 0] = np.nan
    obs = x[ids[:, None], foods]
    return Pairs(pool, ids, foods, obs[:, :, 0:1], obs[:, :, 1:2])


def devices(panel):
    ids, alt = np.where(panel.pairs())
    foods = np.column_stack([np.zeros_like(alt), alt + 1])
    return Pairs(
        panel.first.mean(axis=2),
        ids,
        foods,
        panel.first[ids[:, None], foods],
        panel.later[ids[:, None], foods],
    )


def priors(p, weights):
    """Build one set per draw, leaving out each test person's entire ID."""
    n, f, t = p.pool.shape
    if (
        weights.ndim != 2
        or not len(weights)
        or weights.shape[1] != n
        or not np.isfinite(weights).all()
        or (weights <= 0).any()
    ):
        raise ValueError("Positive weights for all contributors")
    # Exclude before summation. No leakage via subtraction or roundoff.
    by = weights[:, None, :] * ~np.eye(n, dtype=bool)[None]
    sums = (by @ np.nan_to_num(p.pool).reshape(n, f * t)).reshape(-1, n, f, t)
    w = by @ np.isfinite(p.pool[:, :, 0]).astype(float)
    rows = (p.owner[:, None], p.foods)
    denom = w[(slice(None), *rows)]
    if (denom <= 0).any():
        raise ValueError("No other person supplied a target food")
    mu = sums[(slice(None), *rows)] / denom[..., None]
    return mu[:, :, :, None, :]


def prior(p):
    return np.broadcast_to(priors(p, np.ones((1, len(p.pool))))[0], p.history.shape)


def errors(e):
    """One or more batches of errors ending in pair, food, sensor, time."""
    if e.ndim < 4 or e.shape[-3] != 2 or not np.isfinite(e).all():
        raise ValueError("Aligned errors required")
    a, b = e[..., 0, :, :], e[..., 1, :, :]
    level = (np.abs(a) + np.abs(b)) * 0.5
    delta = np.abs(b - a)
    shared = np.where(a * b > 0, np.minimum(np.abs(a), np.abs(b)), 0)
    if not np.allclose(level, 0.5 * delta + shared, rtol=1e-12, atol=1e-12):
        raise ArithmeticError("Absolute loss identity")
    return np.stack([v.mean(axis=(-1, -2)) for v in (level, delta, shared)], axis=-1)


def people(p, loss):
    """Reduction within participant. No assumption of contiguous labels."""
    if loss.shape != (len(p.owner), 3):
        raise ValueError("Unmatched losses")
    ids, idx, count = np.unique(p.owner, return_counts=True, return_inverse=True)
    out = np.zeros((len(ids), 3))
    np.add.at(out, idx, loss)
    return out / count[:, None]


def median(intercept, slope, vote):
    if (
        slope.shape != intercept.shape
        or vote.shape != (len(slope),)
        or not np.isfinite(slope).all()
        or not np.isfinite(intercept).all()
        or not np.isfinite(vote).all()
        or (vote <= 0).any()
    ):
        raise ValueError("Invalid training objective")
    use = slope != 0
    if not use.any():
        return 0.0
    weights = np.broadcast_to(vote.reshape([-1] + [1] * (slope.ndim - 1)), slope.shape)[
        use
    ] * np.abs(slope[use])
    points = -intercept[use] / slope[use]
    order = np.argsort(points)
    cdf = np.cumsum(weights[order])
    j = np.searchsorted(cdf, 0.5 * cdf[-1], side="left")
    return float(np.clip(points[order[j]], 0, 1))


def fit(p):
    mu = prior(p)
    a = mu - p.outcome
    b = p.history - mu
    v = p.vote()
    return np.array([median(a, b, v), median(a[:, 1] - a[:, 0], b[:, 1] - b[:, 0], v)])


def predict(mu, history, alpha):
    if (
        history.ndim != 4
        or history.shape != mu.shape
        or not np.isfinite(history).all()
        or not np.isfinite(mu).all()
    ):
        raise ValueError("Invalid history or means")
    coeff = np.asarray(alpha, dtype=float)
    if (
        coeff.shape not in ((), (len(history),))
        or not ((coeff >= 0) & (coeff <= 1)).all()
    ):
        raise ValueError("One retention per pair or panel")
    return mu + coeff.reshape(-1, 1, 1, 1) * (history - mu)


def forecasts(p, slopes, shrink):
    mu = prior(p)
    if slopes.shape != (len(p.pool), 2) or shrink.shape != (len(p.pool),):
        raise ValueError("Each test ID requires a training fold")
    return {
        "zero": np.zeros_like(mu),
        "mean": mu,
        "copy": p.history,
        "shrink": predict(mu, p.history, shrink[p.owner]),
        **{k: predict(mu, p.history, slopes[p.owner, j]) for j, k in enumerate(SLOPES)},
    }


def report(values):
    return dict(zip(TASKS, values, strict=True))


def contrast(d):
    if d.ndim != 2 or d.shape[1] != 3 or len(d) < 5 or not np.isfinite(d).all():
        raise ValueError("Insufficient people")
    rng = np.random.default_rng(SEED)
    resampled = d[rng.integers(len(d), size=(N, len(d)))].mean(axis=1)
    low, high = np.quantile(resampled, [0.025, 0.975], axis=0)
    return report(
        [
            {
                "change": x.mean(),
                "limits": [lo, hi],
                "improved": int((x < -EPS).sum()),
                "tied": int((np.abs(x) <= EPS).sum()),
            }
            for x, lo, hi in zip(d.T, low, high, strict=True)
        ]
    )


def reweighted(p, weights):
    """Copy minus mean for each positive draw, refitting all references."""
    means = priors(p, weights)
    baseline = errors(means - p.outcome)
    copy = errors(p.history - p.outcome)
    w = weights[:, p.owner] * p.vote()[None, :]
    w = w / w.sum(axis=1, keepdims=True)
    return ((copy[None] - baseline) * w[:, :, None]).sum(axis=1)


def sensitivity(p, draws=N, batch=96):
    if draws < 1 or batch < 1:
        raise ValueError("Positive number of draws")
    rng = np.random.default_rng(REWEIGHT)
    steps = []
    for i in range(0, draws, batch):
        w = rng.exponential(size=(min(batch, draws - i), len(p.pool)))
        steps.append(reweighted(p, w))
    limits = np.quantile(np.concatenate(steps), [0.025, 0.975], axis=0)
    return report(limits.T)


def evaluate(p, slopes, shrink, *, draws=N):
    preds = forecasts(p, slopes, shrink)
    loss = {k: people(p, errors(v - p.outcome)) for k, v in preds.items()}
    n = len(loss["copy"])
    if n < 5:
        raise ValueError("Too few contributors")
    delta = loss["copy"] - loss["mean"]
    cost = loss["fitMeal"] - loss["fitContrast"]
    eq = reweighted(p, np.ones((1, len(p.pool))))[0]
    if not np.allclose(eq, delta.mean(axis=0), atol=1e-10, rtol=0):
        raise ArithmeticError("Weighting changed the aggregate")

    def jointly(x):
        return int(((x[:, 0] < -EPS) & (x[:, 1] > EPS)).sum())

    return {
        "participants": n,
        "pairs": len(p.owner),
        "mae": {k: report(x.mean(axis=0)) for k, x in loss.items()},
        "objective": contrast(cost),
        "objectiveReversal": jointly(cost),
        "copy": contrast(delta),
        "copyReversal": jointly(delta),
        "reweightedCopy": sensitivity(p, draws=draws),
        "versusMean": {k: contrast(loss[k] - loss["mean"]) for k in SLOPES},
    }


def objective_delta(p, weights):
    mu = prior(p)
    loss = [people(p, errors(predict(mu, p.history, a) - p.outcome)) for a in weights]
    return (loss[0] - loss[1]).mean(axis=0)


def influence(p, weights, nested):
    def ranges(rows):
        return report(np.stack([np.min(rows, axis=0), np.max(rows, axis=0)], axis=1))

    return {
        "dropTraining": ranges([objective_delta(p, x) for x in nested]),
        "dropEvaluation": ranges(
            [objective_delta(p.exclude(i), weights) for i in range(len(p.pool))]
        ),
    }
