# SPDX-License-Identifier: MIT
"""Transfer an amplitude between conditions while holding glucose fixed.

All curves here come from the experimental transit equations. The two
coordinates of the response are rate of appearance and change in plasma
glucose. A coefficient learned for one of these coordinates cannot by
itself identify a person's actual volume or fraction.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import flow_bounds as fb
import flow_fit as ff

ARMS = ff.model.ARMS[:3]
CHOICES = {"rate": (0,), "glucose": (1,), "mass": (2,), "mass_rate": (2, 0)}
BOTH = tuple(tuple(j for j in range(3) if j != h) for h in range(3))


def center(mean, source, values):
    """Visits enter explicitly. Only the source columns may be supplied."""
    if (
        len(source) not in (1, 2)
        or len(set(source)) != len(source)
        or not set(source) <= {0, 1, 2}
    ):
        raise ValueError("Expected one or two distinct visit types")
    x = np.asarray(values, float)
    if x.shape[-3:] != (len(source), 2, len(ff.TIMES)) or not np.isfinite(x).all():
        raise ValueError("Incomplete source visits")
    return (x.mean(-1) - mean[list(source)]).mean(-2)


def slopes(reference, y, x):
    """One relative change in the *whole* entry curve per feature.

    Shapes are history by time, person by history by time, and
    person by history by feature. There is no intercept adjustment.
    """
    if (
        reference.ndim != 2
        or y.ndim != 3
        or x.ndim != 3
        or reference.shape != y.shape[1:]
        or y.shape[:2] != x.shape[:2]
    ):
        raise ValueError("Unaligned predictors and rate curves")
    design = reference[None, :, :, None] * x[:, :, None, :]
    target = y - reference
    return np.linalg.lstsq(design.reshape(-1, x.shape[-1]), target.ravel(), rcond=None)[
        0
    ]


@dataclass(frozen=True)
class Fit:
    theta: np.ndarray
    nominal: dict
    bounds: fb.Bounds
    means: np.ndarray
    average_mass: float
    beta: dict
    direct: np.ndarray

    @property
    def rate(self):
        return self.nominal["rate"][:, ff.TIMES]

    def update(self, source, visits, *, variable="rate", mass=None):
        """Calculate one factor from other visits, with no target argument."""
        features = center(self.means.mean(-1), source, visits)
        cols = CHOICES[variable]
        if 2 in cols:
            if 0 not in source or mass is None:
                raise ValueError("Mass requires BR among the observed visits")
            kg = np.asarray(mass, float)
            if (
                kg.shape != features.shape[:-1]
                or not np.isfinite(kg).all()
                or (kg <= 0).any()
            ):
                raise ValueError("Missing source mass")
            features = np.concatenate(
                [features, (kg - self.average_mass)[..., None]], axis=-1
            )
        return self.bounds.clip(1.0 + features[..., list(cols)] @ self.beta[variable])

    def empirical(self, h, source, visits):
        if h in source:
            raise ValueError("Target condition supplied")
        x = center(self.means.mean(-1), source, visits)[..., 0]
        return np.maximum(0, self.means[h, 0] + x[..., None] * self.direct)

    def predict(self, h, source, visits, **kwargs):
        if h not in (0, 1, 2) or h in source:
            raise ValueError("Separate the target and source conditions")
        c = self.update(source, visits, **kwargs)
        return c[..., None] * self.rate[h], c

    def check(self, h, c):
        """Simulate all 120 transitions using the transformed parameters."""
        params = fb.admissible(self.theta, float(c))
        trace = fb.ledger(params, ff.DESIGN[h : h + 1], ff.model.DRINK)
        discrepancies = np.array(
            [
                trace["max_error"],
                np.max(abs(trace["glucose"][0] - self.nominal["glucose"][h])),
                np.max(abs(trace["rate"][0] - c * self.nominal["rate"][h])),
                abs(trace["appeared"][0, -1] - c * self.nominal["appeared"][h, -1]),
            ]
        )
        if not np.isfinite(discrepancies).all() or np.max(discrepancies) > 1e-9:
            raise ArithmeticError("Personal update failed physical checks")
        return discrepancies


def fit(training, mass):
    """Only training people. Mass is present only in source condition BR."""
    training = np.asarray(training, float)
    mass = np.asarray(mass, float)
    if (
        mass.shape != (len(training),)
        or (mass <= 0).any()
        or not np.isfinite(mass).all()
    ):
        raise ValueError("Expected one BR mass per training person")
    means = ff.model.training(training)
    theta = ff.model.fit(means, "joint").theta
    nominal = fb.ledger(theta, ff.DESIGN, ff.model.DRINK)
    pop = nominal["rate"][:, ff.TIMES]
    x = np.stack(
        [center(means.mean(-1), s, training[:, list(s)]) for s in BOTH], axis=1
    )
    y = training[:, :, 0]
    beta = {k: slopes(pop, y, x[:, :, [j]]) for j, k in enumerate(["rate", "glucose"])}
    # The other two histories both include the BR mass as source.
    kg = np.broadcast_to((mass - mass.mean())[:, None, None], (len(y), 2, 1))
    beta["mass"] = slopes(pop[1:], y[:, 1:], kg)
    beta["mass_rate"] = slopes(
        pop[1:], y[:, 1:], np.concatenate([kg, x[:, 1:, :1]], axis=-1)
    )
    # Every history has mean-zero covariate on the training population,
    # so partialling out the three intercepts amounts to centering y.
    direct = np.linalg.lstsq(
        x[:, :, 0].reshape(-1, 1),
        (y - means[:, 0]).reshape(-1, len(ff.TIMES)),
        rcond=None,
    )[0][0]
    return Fit(
        theta, nominal, fb.limits(theta), means, float(mass.mean()), beta, direct
    )
