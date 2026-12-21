"""Nested Brno calibration and an independent Duke application.

Group by participant (including repeat sessions), not by window. A checkpoint
can be used only with its two excluded groups. The production update uses
each Brno calibration prediction once, not full-data training residuals.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import condition_model as m
    from . import dose_score as dose
else:
    import condition_model as m
    import dose_score as dose

POLICIES = ("index", "recorded")


@dataclass(frozen=True)
class Forecast:
    first: np.ndarray
    rerun: np.ndarray


@dataclass(frozen=True)
class Output:
    paths: dict
    spreads: dict
    fit: m.Curve
    weight_observed: np.ndarray
    checks: dict


def inputs(windows, issue, policy):
    if policy not in POLICIES or issue not in ("first", "new"):
        raise ValueError("Unknown diary policy or issue")
    x, _ = dose.features(windows, issue)
    if policy == "index":
        at = 24 if issue == "first" else 18
        x[:, at, 6:12] = 0
        x[:, at, 14:16] = 0
        x[:, at + 1 :, 2:16] = 0
    return x


def predict(ensemble, windows, policy):
    return Forecast(
        *(
            dose.model.predict(ensemble, inputs(windows, k, policy)).astype(float)
            for k in ("first", "new")
        )
    )


class Holder:
    """Keep every forecast attached to its original row, exactly once."""

    def __init__(self, n):
        self.seen = np.zeros(n, int)
        self.paths = {}
        self.spreads = {}

    def add(self, mask, stats, forecast, early):
        pred = m.estimate(stats, forecast.first, early, forecast.rerun)
        self.seen[mask] += 1
        for dest, src in zip((self.paths, self.spreads), pred, strict=True):
            for k, v in src.items():
                if k not in dest:
                    dest[k] = np.full((len(mask), 2, 2), np.nan)
                dest[k][mask] = v

    def result(self, fit, mass, checks):
        if not (self.seen == 1).all() or not all(
            np.isfinite(v).all() for v in (*self.paths.values(), *self.spreads.values())
        ):
            raise ValueError("Missing or duplicated score")
        return Output(self.paths, self.spreads, fit, mass, checks)


def partition(ids, test):
    folds = np.unique(ids[test] % 7)
    if len(folds) != 1 or not np.array_equal(test, ids % 7 == folds[0]):
        raise ValueError("Unexpected test membership")
    f = int(folds[0])
    train, cal, evaluate = dose.model.split(ids, f)
    sizes = [len(np.unique(ids[mask])) for mask in (train, cal, evaluate)]
    if sizes != [40, 8, 8] or not np.array_equal(test, evaluate) or np.any(cal & test):
        raise ValueError("Overlapping or incomplete partition")
    return cal


def brno(index, folder, signature, policy):
    w = index.windows
    ids = w.people
    holder = Holder(len(ids))
    calibration = np.full(w.future.shape, np.nan)
    seen = np.zeros(len(ids), int)
    diagnostics = []
    for test, ensemble in dose.folds(index, "brno", folder, signature):
        cal = partition(ids, test)
        calibration[cal] = dose.model.predict(
            ensemble, inputs(w.subset(cal), "first", policy)
        )
        seen[cal] += 1
        curve, observed = m.fit(ids[cal], w.future[cal], calibration[cal])
        forecast = predict(ensemble, w.subset(test), policy)
        holder.add(test, curve, forecast, w.future[test, :6])
        diagnostics.append(
            (cal.sum(), test.sum(), observed.min(), np.linalg.eigvalsh(curve.cov).min())
        )
    if not (seen == 1).all():
        raise ValueError("Incomplete calibration cross-fit")
    all_curve, mass = m.fit(ids, w.future, calibration)
    bins, scored, minimum, eigen = zip(*diagnostics, strict=True)
    return holder.result(
        all_curve,
        mass,
        {
            "calibration_people_per_split": 8,
            "test_people_per_split": 8,
            "splits": len(diagnostics),
            "calibration_bins": sum(bins),
            "test_bins": sum(scored),
            "minimum_observed_weight": min(minimum),
            "minimum_eigenvalue": min(eigen),
        },
    )


def duke(index, folder, signature, policy, reference):
    w = index.windows
    holder = Holder(len(w.people))
    for mask, ensemble in dose.folds(index, "duke", folder, signature):
        forecast = predict(ensemble, w.subset(mask), policy)
        holder.add(mask, reference.fit, forecast, w.future[mask, :6])
    return holder.result(reference.fit, reference.weight_observed, {"duke_fits": 0})
