# SPDX-License-Identifier: MIT
"""Separate calibration, prediction and scoring. All participant data stay in memory."""

from __future__ import annotations

import numpy as np

import aggregate
import development
import features
import records
import scoring
import training


def history_counts(h):
    observed = np.isfinite(h.labs())
    return {
        "n": len(h),
        "any": int(observed.any(1).sum()),
        "complete": int(observed.all(1).sum()),
        "first_day": observed.sum(0),
    }


def disjoint(*groups):
    flat = np.concatenate(groups)
    if len(flat) != len(np.unique(flat)):
        raise ValueError("Repeated record identifiers")


def prepare(folder, *, include_c=False, write_calibration=None):
    """Read labels for A and B exclusively, including when producing C predictions."""
    a = records.identifiers(folder, "a")
    b = records.identifiers(folder, "b")
    feedback, calibration = records.b_split(b)
    keys = np.array(sorted(calibration))
    dev = development.read(folder)
    h = features.observe(folder, "b", keys)
    outcomes = records.outcomes(folder, "b", keys)
    to_predict = [h]
    ids = None
    if include_c:
        if write_calibration is not None:
            raise ValueError("Freeze calibration first")
        ids = records.identifiers(folder, "c")
        disjoint(a, b, ids)
        to_predict.append(features.observe(folder, "c", ids))
    print("Training fixed predictors", flush=True)
    feedback_report, p = training.fit(dev, *to_predict)
    aggregate.emit("development", feedback_report)
    q = scoring.radii(h.labs(), p[0]["hybrid"], outcomes)
    report = {
        "archives": {
            k: records.verify(records.source(folder, k), k) for k in ("a", "b")
        },
        "keys": {
            k: aggregate.numeric(v)
            for k, v in {
                "a": a,
                "feedback": sorted(feedback),
                "calibration": keys,
            }.items()
        },
        "observed": history_counts(h),
        "targets": training.panel(h.labs(), outcomes),
        "intervals": q,
        "predictions": {k: aggregate.numeric(v) for k, v in p[0].items()},
        "development": aggregate.digest(aggregate.wrap(feedback_report)),
    }
    aggregate.emit("calibration", report, write_calibration)
    if not include_c:
        return None
    return ids, to_predict[1], p[1], dev.scales, q, h, p[0], outcomes
