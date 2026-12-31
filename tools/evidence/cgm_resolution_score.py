"""Person-weighted validation for equal-clock CGM comparisons."""

from __future__ import annotations

from dataclasses import dataclass, fields

import numpy as np

if __package__:
    from . import cgm_resolution_model as m
    from . import meal_hour_score as common
else:
    import cgm_resolution_model as m
    import meal_hour_score as common


@dataclass(frozen=True)
class Scores:
    who: np.ndarray
    unit: np.ndarray
    at: np.ndarray
    tight: np.ndarray
    error: np.ndarray
    scale: np.ndarray
    half: np.ndarray

    def take(self, ix):
        return Scores(*(getattr(self, f.name)[ix] for f in fields(self)))

    @classmethod
    def combine(cls, blocks):
        return cls(
            *(np.concatenate([getattr(b, f.name) for b in blocks]) for f in fields(cls))
        )

    @property
    def count(self):
        return len(self.who)

    @property
    def people(self):
        return len(np.unique(self.who))

    def radii(self):
        mass = m.weights(self.who, self.unit)
        return np.array(
            [m.prior.hour.quantile(abs(v) / self.scale, mass) for v in self.error.T]
        ).round(10)

    def metrics(self):
        absolute = abs(self.error)
        width = 2 * self.half
        penalty = 20 * np.maximum(0, absolute - self.half)
        return np.stack(
            [absolute, self.error, absolute <= self.half, width, width + penalty],
            axis=-1,
        )

    def participants(self):
        # Group first by visit within each participant. For continuous
        # monitoring use one unit per issue, preserving equal time weights.
        labels, ix = np.unique(
            np.stack((self.who, self.unit), axis=1), axis=0, return_inverse=True
        )
        visits = common.participant_mean(ix.reshape(-1), self.metrics())
        return common.participant_mean(labels[:, 0], visits)

    def summary(self, meals):
        stats = self.participants()
        names = ("mae", "bias", "coverage", "width", "interval_score")
        values = {
            k: dict(zip(names, avg, strict=True))
            for k, avg in zip(m.METHODS, stats.mean(axis=0), strict=True)
        }
        res = {"issues": self.count, "people": self.people, "methods": values}
        if meals:
            res["meals"] = len(np.unique(self.unit))
        return res, stats

    def report(self, meals):
        if not self.count:
            return {"people": 0, "issues": 0}
        report, values = self.summary(meals)
        n = self.people
        draws = np.random.default_rng(m.SEED).integers(0, n, size=(10000, n))
        idx = m.METHODS.index("local")
        diffs = {}
        for i, k in enumerate(m.METHODS):
            if i == idx:
                continue
            pairs = {}
            for label, j in (("mae", 0), ("interval_score", 4)):
                a, b = values[:, idx, j], values[:, i, j]
                desc = common.contrast(a, b, draws)
                d = a - b
                loo = (d.sum() - d) / (n - 1) if n > 1 else None
                desc["delete_one"] = None if loo is None else [loo.min(), loo.max()]
                desc["worse"] = int((d > 0).sum())
                pairs[label] = desc
            diffs[k] = pairs
        return {**report, "local_minus": diffs}

    def tables(self, meals):
        result = {
            "all": self.report(meals),
            "timing": self.take(self.tight).report(meals),
        }
        if meals:
            result["original"] = self.take(np.isin(self.at, m.prior.ISSUES)).report(
                True
            )
            result["by_time"] = {
                str(k): self.take(self.at == k).summary(True)[0]
                for k in m.ISSUES
                if (self.at == k).any()
            }
        return result


def evaluate(panel, previous, shared, factors=None):
    pred, scale = m.predict(panel.x, previous, shared)
    error = np.stack([pred[k] for k in m.METHODS], axis=-1) - panel.target[:, None]
    if factors is None:
        half = np.full_like(error, np.nan)
    else:
        factors = np.asarray(factors)
        if (
            factors.shape != (len(m.METHODS),)
            or not (np.isfinite(factors) & (factors >= 0)).all()
        ):
            raise ValueError("Need one calibration factor per method")
        half = scale[:, None] * factors[None]
    return Scores(panel.who, panel.unit, panel.at, panel.tight, error, scale, half)
