# SPDX-License-Identifier: MIT
"""Fit on A, use only feedback labels for decisions, return point forecasts."""

import numpy as np

import combine
import development
import features
import models
import rules

DECISIONS = {
    "levels": {"parent": "last", "kept": True},
    "renal": {"parent": "levels", "kept": True},
    "ward": {"parent": "renal", "kept": True},
    "previous_test": {"parent": "ward", "kept": True},
    "elapsed": {"parent": "previous_test", "kept": False},
}


def join(histories):
    return features.History(
        np.concatenate([h.static for h in histories]),
        np.concatenate([h.series for h in histories]),
    )


def section(predictions, start, end):
    return {k: v[start:end] for k, v in predictions.items()}


def panel(last, y):
    ok = np.isfinite(last) & np.isfinite(y)
    return {
        "total": len(y),
        "any": int(ok.any(1).sum()),
        "all": int(ok.all(1).sum()),
        "lab": ok.sum(0),
    }


def fit(dev, *other):
    """Additional data consist of histories only. No transforms fit on B or C."""
    all_new = join((dev.feedback, *other))
    (in_a, feedback, new), trace = rules.chain(dev, all_new, DECISIONS)
    n = len(dev.feedback)
    for name in new:
        np.testing.assert_array_equal(new[name][:n], feedback[name])
    pairs = {key: (in_a[key], new[key]) for key in new}
    forecasts = models.predict(dev.train, dev.target, all_new, pairs)
    part = section(forecasts, 0, n)
    weights = combine.fit(part, dev.observed, dev.scales)
    final = combine.apply(weights, forecasts)
    feedback = section(final, 0, n)
    mask = np.isfinite(dev.feedback.labs()) & np.isfinite(dev.observed)
    report = {
        "panels": {
            "a": panel(dev.train.labs(), dev.target),
            "feedback": panel(dev.feedback.labs(), dev.observed),
        },
        "scales": dev.scales,
        "path": trace["path"],
        "retained": trace["retained"],
        "scores": {
            k: development.diagnostic(v, dev.observed, mask, dev.scales)
            for k, v in feedback.items()
        },
        "weights": {
            key: {"order": m.names, "by_lab": m.weights} for key, m in weights.items()
        },
    }
    out = []
    for h in other:
        out.append(section(final, n, n + len(h)))
        n += len(h)
    return report, out
