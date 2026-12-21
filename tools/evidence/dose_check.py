"""Independent centered windows, sensor carry, GRU and primary bootstrap.

Start from the original release's aligned sensor and encoded event bins.
Do not use the new nutrient reader, eligibility masks or torch inputs.
"""

from __future__ import annotations

import json
from collections import defaultdict

import numpy as np

if __package__:
    from . import rollout_model as model
    from . import rollout_train as train
else:
    import rollout_model as model
    import rollout_train as train


def eligible(s):
    for t in range(24, len(s.readings) - 23):
        if not s.log[t, 2] or not s.log[t, 13]:
            continue
        if not np.isfinite(s.readings[[t - 1, t + 5, t + 11, t + 23]]).all():
            continue
        if all(
            np.sum(np.isfinite(s.readings[i - 24 : i]), axis=0).min() >= 18
            for i in (t, t + 6)
        ):
            yield t


def independent(rows, lag, use, mask):
    """Recreate the observation features explicitly, last observation first."""
    batch = np.zeros((len(rows), 48 - lag, 22), np.float32)
    for i, (s, t) in enumerate(rows):
        start = t + lag - 24
        batch[i, :, :16] = s.log[start : t + 24]
        if mask:
            batch[i, 24 - lag, 3:6] = 0
            batch[i, 24 - lag, 13] = 0
        for k, (center, scale) in enumerate(((100, 20), (75, 15))):
            val = 0.0
            when = start - 24
            for j in range(start, t + 24):
                if j < t + use and np.isfinite(s.readings[j, k]):
                    when = j
                    val = (float(s.readings[j, k]) - center) / scale
                b = batch[i, j - start]
                b[16 + k] = val
                b[18 + k] = int(when == j)
                b[20 + k] = min(1, (j - when) / 24)
    return batch


def recurrence(rows, fit, tag, masked):
    lag = 0 if tag == "first" else 6
    inputs = independent(rows, lag, 6 if tag == "new" else 0, masked)
    ensemble, _ = train.restore(fit)
    values = [model.numpy_predict(w, inputs)[:, [11 - lag, 23 - lag]] for w in ensemble]
    return np.mean(values, axis=0)


def verify(sessions, folder, site, output, report):
    grouped = defaultdict(list)
    for s in sessions:
        for t in eligible(s):
            grouped[s.foods.person].append((s, t))
    flat = [x for _, items in sorted(grouped.items()) for x in items]
    if len(flat) != report["bins"] or len(grouped) != report["people"]:
        raise ValueError("Independent eligibility")
    ids = np.asarray([s.foods.person for s, t in flat])
    true = np.array([s.readings[t + 11, 0] for s, t in flat])
    assigned = ids % 7 if site == "brno" else np.full(len(ids), 7)
    checks = 0
    diff = 0.0
    primary = np.zeros_like(true, dtype=float)
    for f in np.unique(assigned):
        source = folder / f"fit-{f}.json" if f < 7 else train.FIT
        fit = json.loads(source.read_bytes())
        test = assigned == f
        rows = [item for item, yes in zip(flat, test, strict=True) if yes]
        for tag in ("first", "clock", "new"):
            for masked in (False, True):
                key = tag + ("_without" if masked else "")
                scores = recurrence(rows, fit, tag, masked)
                if tag != "first" and not masked:
                    primary[test] += np.abs(scores[:, 0, 0] - true[test]) * (
                        1 if tag == "new" else -1
                    )
                diff = max(diff, float(np.max(np.abs(output[key][test] - scores))))
                checks += scores.size
    if not diff < 0.0001:
        raise ValueError("Prediction mismatch", diff)
    people = sorted(grouped)
    d = np.array([primary[ids == k].mean() for k in people])
    draws = np.random.default_rng(20261221).choice(
        d, size=(10000, len(d)), replace=True
    )
    lo, hi = np.quantile(draws.mean(1), [0.025, 0.975])
    values = report["contrasts"]["new_minus_clock"]["error"]
    estimates = np.array([values[k][0, 0] for k in ("mean", "lower", "upper")])
    discrepancy = float(np.max(np.abs(estimates - [d.mean(), lo, hi])))
    if discrepancy > 0.0001 or values["lower_count"][0, 0] != (d < 0).sum():
        raise ValueError("Person/interval mismatch")
    return {
        "outputs": checks,
        "max_difference": diff,
        "primary_max_difference": discrepancy,
    }
