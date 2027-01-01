"""Marginalize protocol mixtures for synthetic HbA1c forecasts.

The residual adjustment learned from a different study is optional and
bounded to its marginal input ranges. Pharmacology never uses survey or
country labels. All outputs are research model comparisons.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import NamedTuple

import numpy as np

from . import followup, levels, response

MODELS = ("simulated", "adjusted", "wide", "rescaled", "ensemble")
NOMINAL = 0.60


@dataclass(frozen=True)
class Branch:
    """One point of a discrete mixture, not a patient's treatment record.

    The two shifts are external differences in active protocols. Their
    empirical origin and carryover assumptions must be supplied separately.
    """

    share: float
    background: str = "none"
    smoking: str = "never"
    prior_metformin: bool = False
    prior_su: bool = False
    active: bool = True
    shift_a1c: float = 0.0
    shift_fpg: float = 0.0

    def __post_init__(self):
        response.number(self.share, 0, 1, "mixture share")
        response.number(self.shift_a1c, -10, 10, "HbA1c contrast")
        response.number(self.shift_fpg, -260, 260, "FPG contrast")
        if (
            self.background not in response.BACKGROUNDS
            or self.smoking not in response.SMOKING
        ):
            raise ValueError("Unknown trial covariate")
        if not all(
            isinstance(x, bool)
            for x in (self.active, self.prior_metformin, self.prior_su)
        ):
            raise ValueError("Boolean indicators required")


def within(q):
    result = np.ones(len(q["age"]), bool)
    for k, (low, high) in followup.BOUNDS.items():
        result &= (q[k] >= low) & (q[k] <= high)
    return result


def adjustment(q, b, *, reduced=False):
    """Return zero correction outside support. Check the intervention mix separately."""
    keep = within(q)
    model = followup._model()
    data = model["sensitivity" if reduced else "all"]
    u = np.zeros(len(keep))
    high = np.zeros(len(keep), bool)
    if keep.any():
        col = {
            **q,
            **{
                k: np.full(len(keep), v)
                for k, v in {
                    "biguanide": b.prior_metformin,
                    "su": b.prior_su,
                    "dpp4": False,
                    "insulin": False,
                }.items()
            },
        }
        z = np.column_stack(
            [
                col[k][keep] / d
                for k, d in zip(model["features"], model["units"], strict=True)
            ]
            + [np.full(keep.sum(), float(b.active))]
        )
        u[keep] = data["offset"][0] + z @ data["offset"][1:] - q["a1c"][keep]
        support = data["baseline_support"]
        mat = np.zeros((z.shape[1], z.shape[1]))
        mat[np.triu_indices(len(mat))] = support["matrix"]
        mat += np.triu(mat, 1).T
        v = z - support["center"]
        high[keep] = np.sum((v @ mat) * v, axis=1) > support["p95"]
    return u, high


class Component(NamedTuple):
    share: float
    simulated: np.ndarray
    adjusted: np.ndarray
    fpg: np.ndarray
    auc: np.ndarray
    leverage: np.ndarray


@dataclass(frozen=True, repr=False)
class Forecast:
    """A set of conditional distributions for each synthetic participant."""

    parts: tuple[Component, ...]
    baseline: np.ndarray
    support: np.ndarray
    fit: dict

    def __post_init__(self):
        if (
            not self.parts
            or abs(sum(v.share for v in self.parts) - 1) > 1e-10
            or any(v.share <= 0 or not np.isfinite(v.share) for v in self.parts)
        ):
            raise ValueError("Positive shares must sum to one")
        if (
            not np.isfinite(self.baseline).all()
            or self.baseline.ndim != 1
            or len(self.baseline) == 0
            or self.support.dtype.kind != "b"
            or self.support.shape != self.baseline.shape
        ):
            raise ValueError("Expected nonempty profiles")
        for part in self.parts:
            if any(
                a.shape != self.baseline.shape or not np.isfinite(a).all()
                for a in part[1:]
            ):
                raise ValueError("Malformed profile component")
            if np.any(part.simulated[~self.support] != part.adjusted[~self.support]):
                raise ValueError("Out-of-range learning")
        response.number(self.fit["adjusted_sd"], 1e-5, 10, "learned scale")
        response.number(self.fit["simulated_sd"], 1e-5, 10, "simulation scale")
        response.number(self.fit["share"], 0, 1, "ensemble share")

    def mixture(self, name):
        if name not in MODELS:
            raise ValueError("Unknown forecast")
        a = self.fit["share"]
        for b in self.parts:
            if name == "ensemble":
                yield b.share * (1 - a), b.simulated, NOMINAL
                yield (
                    b.share * a,
                    b.adjusted,
                    np.where(self.support, self.fit["adjusted_sd"], NOMINAL),
                )
            else:
                center = (
                    b.simulated if name in ("simulated", "rescaled") else b.adjusted
                )
                scale = NOMINAL
                if name in ("wide", "rescaled"):
                    sd = self.fit["adjusted_sd" if name == "wide" else "simulated_sd"]
                    scale = np.where(self.support, sd, NOMINAL)
                yield b.share, center, scale

    def rates(self, cut):
        """Return probabilities as fractions. Each branch contributes its own CDF."""
        limit = response.number(cut, 0, 20, "target")
        return {
            k: sum(
                w * levels.normal((limit - self.baseline - u) / s)
                for w, u, s in self.mixture(k)
            )
            for k in MODELS
        }

    def summary(self):
        d = {k: sum(w * u for w, u, _ in self.mixture(k)) for k in MODELS}
        for key in ("fpg", "auc", "leverage"):
            d[key] = sum(b.share * getattr(b, key) for b in self.parts)
        return d

    def quantile(self, name, weights, p, *, change=True):
        """Quantile of the population mixture, not the typical personal quantile."""
        if not isinstance(change, bool):
            raise TypeError("Boolean contrast flag required")
        p = response.number(p, 1e-5, 1 - 1e-5, "quantile")
        w = np.asarray(weights)
        if (
            w.shape != self.baseline.shape
            or w.dtype.kind not in "ifu"
            or not np.isfinite(w).all()
            or np.any(w < 0)
            or abs(w.sum() - 1) > 1e-9
        ):
            raise ValueError("Check population weights")
        parts = list(self.mixture(name))
        u = np.concatenate([a if change else self.baseline + a for _, a, _ in parts])
        total = np.concatenate([a * w for a, _, _ in parts])
        sd = np.concatenate([np.broadcast_to(a, w.shape) for _, _, a in parts])
        lo = float(np.min(u - 8 * sd))
        hi = float(np.max(u + 8 * sd))
        for _ in range(34):
            mid = (lo + hi) / 2
            if total @ levels.normal((mid - u) / sd) < p:
                lo = mid
            else:
                hi = mid
        return (lo + hi) * 0.5


def project(
    q, branches, mg, weeks, fit, *, measured=False, variable=False, reduced=False
):
    """Hold learned 24-week offsets beyond week 24 and ramp earlier ones.

    Prior SGLT2 use is approximated by no new class increment. It does
    not remove exposure to the index drug. For an existing-user branch
    we set the active indicator in the external regression to zero.
    """
    weeks = response.number(weeks, 0, 52, "time")
    if weeks <= 0:
        raise ValueError("Positive follow-up required")
    if not all(isinstance(x, bool) for x in (measured, variable, reduced)):
        raise ValueError("Expected Boolean model switches")
    scale = min(1.0, weeks / 24.0)
    parts = []
    for b in branches:
        if not b.share:
            continue
        pk = response.parameters(
            q,
            background=b.background,
            smoking=b.smoking,
            measured=measured,
            variable=variable,
        )
        y = response.response(pk, mg, weeks)
        offset, hi = adjustment(q, b, reduced=reduced)
        a1c = b.active * y["delta_a1c"] + scale * b.shift_a1c
        fpg = b.active * y["delta_fpg"] + scale * b.shift_fpg
        parts.append(
            Component(
                b.share, a1c, a1c + scale * offset, fpg, response.area(pk, mg), hi
            )
        )
    return Forecast(tuple(parts), q["a1c"], within(q), dict(fit))
