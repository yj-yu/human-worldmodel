# SPDX-License-Identifier: MIT
"""Matched training sizes for eight predictors. No follow-up from a test site."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import aggregate
import change_fit as fit
import held_time as ht
import personal_fit
import personal_time as pt
import records

SMALL = personal_fit.SIZES[0]


@dataclass(frozen=True)
class Study:
    names: tuple
    units: tuple
    x: np.ndarray
    y: np.ndarray
    initial: np.ndarray

    @property
    def eligible(self):
        return np.isfinite(self.y) & np.isfinite(self.initial)

    def scales(self):
        # For the loss only. No full-cohort statistics enter a subset fit.
        value = np.nanmean(np.abs(self.y - self.initial), axis=0)
        if not np.all(np.isfinite(value) & (value > 0)):
            raise ValueError("Invalid reporting scales")
        return value


def seven(data):
    ids, x, _ = pt.challenge(data, "a")
    y = records.outcomes(data, "a", ids)[:, pt.COLS]
    use = x[:, 0, 0] >= 18
    return Study(pt.TESTS, pt.UNITS, x[use, -1], y[use], pt.level(x[use, 0]))


def six(data):
    a = ht.read_training(data, "a", records.identifiers(data, "a"))
    a = a.subset(a.x[:, 0] >= 18)
    return Study(ht.LABS, ht.UNITS, a.x, a.y, ht.last(a.x))


def paths(n, sizes):
    """Each subset includes all budgeted stays, including those without a repeat."""
    for r, size, mask in personal_fit.nested(n):
        if size in sizes:
            yield r, size, mask
    yield 0, n, np.ones(n, dtype=bool)


def run(study, targets, sizes):
    n = len(study.x)
    budgets = (*sizes, n)
    panels = np.concatenate(list(targets.values()))
    cut = np.cumsum([len(x) for x in targets.values()])[:-1]
    keep = study.eligible
    if n != 3994 or any(x.shape[1] != study.x.shape[1] for x in targets.values()):
        raise ValueError("Unknown study")
    if not np.all(np.isfinite(fit.latest(study.x))[keep]):
        raise ValueError("Training anchor mismatch")
    predictions = {k: {v: [] for v in budgets} for k in targets}
    meta = {s: [] for s in budgets}
    for r, s, use in paths(n, sizes):
        if s == SMALL or s == n:
            print("Fitting", s, "stays, path", r + 1, flush=True)
        columns = []
        tuning = []
        selected = keep & use[:, None]
        for j, active in enumerate(selected.T):
            p, params = fit.train(study.x[active], study.y[active, j], j, panels)
            columns.append(p)
            tuning.append(params)
        pred = np.stack(columns, axis=1)
        meta[s].append(
            {
                "mask": aggregate.numeric(use),
                "counts": selected.sum(0),
                "oof": [p.oof for p in tuning],
                "weights": [p.weights for p in tuning],
                "penalty": [fit.PENALTY[p.penalties] for p in tuning],
            }
        )
        for name, part in zip(targets, np.split(pred, cut), strict=True):
            predictions[name][s].append(part)
    summary = {}
    for size, meta_rows in meta.items():
        if len(meta_rows) != (1 if size == n else personal_fit.PATHS):
            raise ValueError("Wrong number of fits")
        weights = np.array([row["weights"] for row in meta_rows])
        counts = np.array([row["counts"] for row in meta_rows])
        summary[str(size)] = {
            "draws": len(meta_rows),
            "fit_digest": aggregate.digest(meta_rows),
            "min_fitted": counts.min(0),
            "max_fitted": counts.max(0),
            "mean_weight_level": weights[:, :, 0].mean(0),
            "mean_weight_change": weights[:, :, 1].mean(0),
        }
    fit_report = {
        "labs": study.names,
        "units": study.units,
        "inputs": aggregate.numeric(study.x),
        "targets": aggregate.numeric(study.y),
        "eligibility": aggregate.numeric(keep),
        "scales": study.scales(),
        "budgets": summary,
        "methods": fit.METHODS,
    }
    hashes = {}
    for name, tables in predictions.items():
        hashes[name] = {"inputs": aggregate.numeric(targets[name]), "budgets": {}}
        for s, draws in tables.items():
            tables[s] = np.stack(draws)
            hashes[name]["budgets"][str(s)] = aggregate.numeric(tables[s])
    return fit_report, hashes, predictions


def development(data, output):
    """Repeat the six-test fits using only A, before hospital data are available."""
    a = six(data)
    report, _, _ = run(a, {"source": a.x}, (SMALL,))
    aggregate.emit("change_hourly_fit", report, output)
