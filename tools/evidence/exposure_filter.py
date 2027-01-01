"""Forward-only conditioning of aggregate oral exposure hypotheses.

The observation operator measures total plasma concentrations. It does
not observe clearance, anatomical tissue concentrations, clinical
outcomes or the identity of a person. The five anchors are study-level
profiles, not population subtypes. See EXPOSURE_FILTER_PLAN.md.
"""

from __future__ import annotations

import itertools
import json
import math
from dataclasses import dataclass, replace
from statistics import NormalDist

import numpy as np

from human_worldmodel.biology.kinetic_flow import TransitPK

from . import exposure_model as m
from .exposure_filter_fit import LOCK, PLAN


def load():
    d = json.loads(LOCK.read_text())
    if d["plan"] != PLAN or d["quadrature"] != 3:
        raise ValueError("Wrong profile lock")
    return d


def quadrature(d, meal):
    """Gaussian quadrature for independent log speed deviations."""
    nodes = [(-math.sqrt(3.0), 1.0 / 6), (0.0, 2.0 / 3), (math.sqrt(3.0), 1.0 / 6)]
    sd = d["log_sd"]
    selected = [(k, x) for k, x in d["profiles"].items() if x["meal"] == meal]
    if not selected:
        raise ValueError("Specify fast or fed")
    for field, record in selected:
        ref = TransitPK(**record["pk"])
        for (x, p), (y, q), (z, r) in itertools.product(nodes, repeat=3):
            # Dilate the entire clock without affecting AUC, then
            # perturb the two oral rates separately.
            speed = math.exp(sd["tempo"] * z)
            profile = replace(
                ref,
                ka=ref.ka * speed * math.exp(sd["input"] * x),
                transit=ref.transit * speed * math.exp(sd["arrival"] * y),
                central=ref.central / speed,
                peripheral=ref.peripheral / speed,
            )
            yield field, profile, p * q * r / len(selected)


def calibrated(pk, factor):
    """Scale AUC by changing apparent parameters, never drug amount."""
    return replace(
        pk,
        central=pk.central / factor,
        clearance=pk.clearance / factor,
        exchange=pk.exchange / factor,
        peripheral=pk.peripheral / factor,
    )


@dataclass(frozen=True)
class Posterior:
    weights: np.ndarray
    log_gain: np.ndarray
    variance: float

    @property
    def multiplier(self):
        return np.exp(self.log_gain + 0.5 * self.variance)

    def mean(self, raw):
        return (self.weights * self.multiplier) @ raw

    def quantile(self, raw, level):
        """Pointwise mixture quantile. The bounds need not be realizable paths."""
        if not 0.0 < level < 1.0:
            raise ValueError("Invalid quantile")
        normal = NormalDist()
        sigma = math.sqrt(self.variance)
        out = []
        for values in raw.T:
            if not np.any(values):
                out.append(0.0)
                continue
            if np.min(values) <= 0.0:
                raise ValueError("Nonpositive component")
            centers = np.log(values) + self.log_gain
            q = normal.inv_cdf(level) * sigma
            lo, hi = min(centers) + q, max(centers) + q
            for _ in range(36):
                mid = 0.5 * (lo + hi)
                cdf = sum(
                    w * normal.cdf((mid - c) / sigma)
                    for c, w in zip(centers, self.weights, strict=True)
                )
                if cdf < level:
                    lo = mid
                else:
                    hi = mid
            out.append(math.exp(0.5 * (lo + hi)))
        return np.asarray(out)


def posterior(weights, expected, values, sigma, amplitude):
    """Integrate a shared log-gain analytically, then update shape weights."""
    if (
        expected.shape != (len(weights), len(values))
        or len(values) != len(sigma)
        or np.any(expected <= 0.0)
        or not np.all(np.isfinite(expected))
        or not np.all(np.isfinite(values))
        or np.any(values <= 0.0)
    ):
        raise ValueError("Invalid conditioning values")
    residual = np.log(values) - np.log(expected)
    precision = 1.0 / sigma**2
    var = 1.0 / (amplitude**-2 + np.sum(precision))
    gain = var * (residual @ precision)
    # Constants incl. log determinant are shared by the hypotheses.
    loglike = -0.5 * (
        ((residual - gain[:, None]) ** 2) @ precision + (gain / amplitude) ** 2
    )
    w = weights * np.exp(loglike - loglike.max())
    return Posterior(w / w.sum(), gain, var)


class Bank:
    """Nominal 24 h interval since the final one of one or five inputs."""

    def __init__(self, meal, mg, events=1, data=None):
        if (
            type(events) is not int
            or events not in (1, 5)
            or type(mg) not in (int, float)
            or not math.isfinite(mg)
            or not 1.0 <= mg <= 25.0
        ):
            raise ValueError("Study outside supported input range")
        if data is None:
            data = load()
        self.mg = mg
        self.meal = meal
        self.events = events
        self.fields, self.profiles, w = zip(*quadrature(data, meal))
        self.weights = np.array(w)
        self.gain = data["log_sd"]["exposure"]
        self.clock = np.asarray(data["reveal"])
        self.sigma = np.asarray(data["observation"])
        self.area = np.array(
            [pk.interval_auc(doses=events) * mg for pk in self.profiles]
        )
        self.total = np.array([1000.0 / p.clearance * mg for p in self.profiles])
        self.probes = self.design(self.clock)

    def design(self, times):
        t = np.asarray(times, dtype=float)
        if (
            t.ndim != 1
            or not len(t)
            or not np.all(np.isfinite(t))
            or np.min(t) < 0.0
            or np.max(t) > 72.0
        ):
            raise ValueError("Invalid sampling clock")
        grid = t[None, :] + 24.0 * np.arange(self.events)[:, None]
        return np.stack(
            [m.concentration(p, grid, self.mg).sum(axis=0) for p in self.profiles]
        )

    def observed(self, history):
        if len(history) > len(self.clock) or any(
            type(y) not in (int, float)
            or not math.isfinite(y)
            or not 0.001 <= y <= 5000.0
            for y in history
        ):
            raise ValueError("Reveal a prefix of positive group means")
        return np.asarray(history, dtype=float)

    def update(self, history=()):
        values = self.observed(history)
        j = len(history)
        return posterior(
            self.weights, self.probes[:, :j], values, self.sigma[:j], self.gain
        )

    def comparators(self, times, history, design=None):
        """Prior, geometric rescaling, scale-only shrinkage, carry and first lock."""
        v = self.observed(history)
        if not len(v):
            raise ValueError("Need a reveal")
        if design is None:
            design = self.design(times)
        prior = self.update()
        expected = (self.weights @ self.probes)[: len(v)]
        typical = prior.mean(design)
        scalar = posterior(
            np.ones(1), expected[None, :], v, self.sigma[: len(v)], self.gain
        )
        model = m.load()[1]["exchange"]
        pk, ext = model.formulation(self.meal)
        first = m.input_curves(
            pk,
            [(-24.0 * i, self.mg * ext) for i in range(self.events)],
            np.asarray(times),
        )
        return {
            "prior": typical,
            "rescale": (self.weights @ design) * np.exp(np.mean(np.log(v / expected))),
            "shrink": (self.weights @ design) * scalar.multiplier[0],
            "carry": np.full_like(typical, v[-1]),
            "first": first,
            "filter": self.update(history).mean(design),
        }
