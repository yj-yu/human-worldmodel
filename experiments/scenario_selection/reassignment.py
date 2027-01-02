# SPDX-License-Identifier: MIT
"""Agreement before and after randomly reassigning displays to inputs.

The permutation preserves all pooled frequencies, including the distribution
of each policy's probabilities. It need not give an admissible display for
the recipient. This is a diagnostic, not a randomization test of a treatment.
"""

from __future__ import annotations

import numpy as np


def expected(q, r, *, categorical=False):
    """Exact mean over uniform permutations, including fixed points.

    q and r are pooled frequencies, one entry per field on the last axis.
    Binary attributes count equally. A categorical response counts once.
    """
    q, r = np.broadcast_arrays(np.asarray(q, float), np.asarray(r, float))
    if q.ndim == 0 or not q.size:
        raise ValueError("Expected pooled frequencies")
    for v in (q, r):
        if not ((v >= -1e-9) & (v <= 1 + 1e-9)).all():
            raise ValueError("Invalid frequency")
        if categorical and not np.allclose(v.sum(axis=-1), 1, atol=1e-9, rtol=0):
            raise ValueError("Expected a distribution over categories")
    if categorical:
        return (q * r).sum(axis=-1)
    return (q * r + (1 - q) * (1 - r)).mean(axis=-1)


def _statistics(x, m, d, ref, categorical):
    # The first m columns are matched agreements. All remaining columns
    # are the mean slot and recorded frequencies for the same sample.
    match = x[:, :m]
    q = x[:, m:-d].reshape(len(x), m, d)
    truth = x[:, None, -d:]
    shuffled = expected(q, truth, categorical=categorical)
    gain = match - shuffled
    return np.stack([match, shuffled, gain, gain - gain[:, ref, None]], axis=-1)


def analyze(slots, recorded, *, groups=None, categorical=False, seed, repeats=4000):
    """Paired percentile intervals, re-evaluating both margins in every draw.

    Resample clusters, then divide by the number of records in the replicate.
    When groups=None, the resampling unit is a single record.
    """
    y = np.asarray(recorded, float)
    if y.ndim != 2 or not y.size or not np.isin(y, [0, 1]).all():
        raise ValueError("Expected binary reference rows")
    n, d = y.shape
    names = list(slots)
    m = len(names)
    if "bank" not in slots or repeats < 2:
        raise ValueError("Need a reference policy and at least two resamples")
    q = np.stack([slots[name] for name in names], axis=1).astype(float)
    if q.shape != (n, m, d):
        raise ValueError("Policies and reference rows must agree")
    correct = expected(q, y[:, None, :], categorical=categorical)
    x = np.column_stack([correct, q.reshape(n, -1), y])
    params = m, d, names.index("bank"), categorical
    point = _statistics(x.mean(axis=0, keepdims=True), *params)[0]
    if groups is None:
        size = np.ones(n, dtype=int)
        total = x
    else:
        if np.shape(groups) != (n,):
            raise ValueError("Need a group for each record")
        _, ix, size = np.unique(groups, return_inverse=True, return_counts=True)
        total = np.zeros((len(size), x.shape[1]))
        np.add.at(total, ix, x)
    rng = np.random.default_rng(seed)
    draws = []
    for start in range(0, repeats, 100):
        indices = rng.integers(len(size), size=(min(100, repeats - start), len(size)))
        w = np.array([np.bincount(row, minlength=len(size)) for row in indices])
        means = (w @ total) / (w @ size)[:, None]
        draws.append(_statistics(means, *params))
    lo, hi = np.quantile(np.concatenate(draws), [0.025, 0.975], axis=0)
    fields = ("assigned", "permuted", "excess", "excess_vs_bank")
    return {
        name: {
            key: dict(
                zip(
                    ("mean", "low", "high"),
                    (point[i, j], lo[i, j], hi[i, j]),
                    strict=True,
                )
            )
            for j, key in enumerate(fields)
        }
        for i, name in enumerate(names)
    }


def from_report(study, *, categorical=False):
    """Reconstruct point estimates from released margins and mismatch alone."""
    cols = study["targets"]["primary"]

    def mean(name):
        return np.array([study["pooled"][name][k] for k in cols])

    observed = mean("observed")
    out = {}
    for m in study["pooled"]:
        if m == "observed":
            continue
        assigned = 1 - study["measures"][f"primary.{m}.mismatch"]["mean"]
        shuffled = float(expected(mean(m), observed, categorical=categorical))
        out[m] = {
            "assigned": assigned,
            "permuted": shuffled,
            "excess": assigned - shuffled,
        }
    for entry in out.values():
        entry["excess_vs_bank"] = entry["excess"] - out["bank"]["excess"]
    return out


def main():
    """Print scores as percentages computed from group summaries alone."""
    import json
    from pathlib import Path

    r = json.loads((Path(__file__).parent / "report" / "heldout.json").read_text())
    for name, data, cat in [
        ("IST", r["stroke"], False),
        ("IST repeat", r["stroke_secondary"], False),
        ("SUPPORT2 logistic", r["support"]["ridge"], True),
        ("SUPPORT2 trees", r["support"]["tree"], True),
    ]:
        print(name)
        print("Selection     Assigned (%)   Permuted (%)   Excess (pp)   Change (pp)")
        methods = from_report(data, categorical=cat)
        for label in (
            "bank",
            "nearest",
            "consensus",
            "band_1",
            "band_5",
            "anchor",
            "sorted",
        ):
            d = methods[label]
            print(
                f"{label:12s} {100 * d['assigned']:12.3f} {100 * d['permuted']:14.3f} "
                f"{100 * d['excess']:13.3f} {100 * d['excess_vs_bank']:13.3f}"
            )


if __name__ == "__main__":
    main()
