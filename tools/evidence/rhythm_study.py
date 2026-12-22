"""Evaluate breathing forecasts for an unseen person and unseen command.

Molina Arias et al., 2026, AGH v1, CC BY 4.0. See RHYTHM_PROTOCOL.md.
This analysis retains no per-person measurements or estimates on disk.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_data as data
    from . import rhythm_fit as fit
else:
    import rhythm_data as data
    import rhythm_fit as fit

PROTOCOL = "734fe043bd6e4ab86a72808a8abf1a66f50a4c78"
FILE = Path(__file__).with_name("rhythm_results.json")
OPEN = ("free", "target", "constant", "context", "command", "order", "both")
FEEDBACK = ("command", "hold", "update")
INITIAL = (("command", k) for k in ("context", "free", "target", "constant", "order"))
CREATED = tuple(INITIAL) + (("both", "command"), ("target", "free"))
UPDATED = (("update", "command"), ("update", "hold"), ("hold", "command"))


def contrast(change):
    if change.ndim != 1 or not np.all(np.isfinite(change)) or len(change) < 10:
        raise ValueError("Suppressed or malformed paired comparison")
    n = len(change)
    draws = np.random.default_rng(72319).integers(n, size=(10000, n))
    ci = np.percentile(change[draws].mean(axis=1), [2.5, 97.5])
    removed = (change.sum() - change) / (n - 1)
    return {
        "change": float(change.mean()),
        "ci": ci.tolist(),
        "improved": int((change < 0).sum()),
        "loo_range": [float(removed.min()), float(removed.max())],
    }


def assess(person, actual, estimates, pairs):
    # Align people and issues before computing any of the paired differences.
    names = list(estimates)
    stack = np.column_stack([actual, *estimates.values()])
    mask = np.all(np.isfinite(stack), axis=1)
    groups = np.unique(person[mask])
    if len(groups) < 10:
        return None

    def average(arr):
        return np.stack([arr[mask & (person == i)].mean(axis=0) for i in groups])

    mean = average(stack).mean(axis=0)
    err = stack[:, 1:] - stack[:, 0:1]
    bias = average(err).mean(axis=0)
    loss = average(np.abs(err))
    scores = {}
    for j, k in enumerate(names):
        scores[k] = {
            "mean": float(mean[j + 1]),
            "bias": float(bias[j]),
            "mae": float(loss[:, j].mean()),
        }
    return {
        "people": len(groups),
        "trials": int(mask.sum()),
        "observed": float(mean[0]),
        "models": scores,
        "changes": {
            a + "-" + b: contrast(loss[:, names.index(a)] - loss[:, names.index(b)])
            for a, b in pairs
        },
    }


def score(d, predictions, subset=None):
    take = np.ones(len(d.person), bool) if subset is None else subset

    def compute(j, keys, pairs):
        return assess(
            d.person[take],
            d.outcome[take, j],
            {k: predictions[k][take, j] for k in keys},
            pairs,
        )

    return {
        k: {
            "initial": compute(j, OPEN, CREATED),
            "feedback": compute(j, FEEDBACK, UPDATED),
        }
        for j, k in enumerate(data.LABELS)
    }


def differences(d, predictions):
    def rows(r):
        grab = np.flatnonzero(d.ratio == r)
        return grab[np.argsort(d.person[grab])]

    lo = rows(1.5)
    hi = rows(4)
    np.testing.assert_array_equal(d.person[lo], d.person[hi])

    def delta(x, j):
        return x[hi, j] - x[lo, j]

    out = {}
    for j, k in enumerate(data.LABELS):
        values = {}
        for label, keys, pairs in [
            ("initial", OPEN, CREATED),
            ("feedback", FEEDBACK, UPDATED),
        ]:
            estimate = {m: delta(predictions[m], j) for m in keys}
            estimate["zero"] = np.zeros(len(lo))
            values[label] = assess(
                d.person[hi],
                delta(d.outcome, j),
                estimate,
                [*pairs, *[(m, "zero") for m in keys]],
            )
        out[k] = values
    return out


def summaries(d, p):
    result = {}

    def pooled(v):
        if len(v) < 10:
            raise ValueError("Suppressed group")
        return [float(v.mean()), float(v.std(ddof=1))]

    for r in data.RATIOS:
        row = {}
        for j, k in enumerate(data.LABELS):
            columns = {"observed": d.outcome, "early": d.early, **p}
            valid = (d.ratio == r) & np.all(
                np.isfinite(np.stack([x[:, j] for x in columns.values()])), axis=0
            )
            if len(np.unique(d.person[valid])) < 10:
                row[k] = None
                continue
            np.testing.assert_equal(len(np.unique(d.person[valid])), int(valid.sum()))
            row[k] = {
                "n": int(valid.sum()),
                "mean_sd": {key: pooled(col[valid, j]) for key, col in columns.items()},
                "mae": {
                    key: float(np.mean(np.abs((col - d.outcome)[valid, j])))
                    for key, col in p.items()
                },
            }
        result[str(r)] = row
    return result


def rounded(d):
    if isinstance(d, (np.floating, float)):
        return round(float(d), 8)
    if isinstance(d, dict):
        return {k: rounded(v) for k, v in d.items()}
    if isinstance(d, (list, tuple)):
        return [rounded(x) for x in d]
    return d


def study(d, audit):
    schemes = {k: fit.forecast(d, k, verify=True) for k in ("joint", "person", "ends")}
    joint = schemes["joint"]
    endpoints = np.isin(d.ratio, [1.5, 4])
    return rounded(
        {
            "credit": "Molina Arias et al. 2026, AGH v1, doi:10.58032/AGH/D5WLM0, CC BY 4.0. Derived forecasts and aggregate results, no source records.",
            "source": data.EXPECTED,
            "protocol": PROTOCOL,
            "units": dict(zip(data.LABELS, data.UNITS, strict=True)),
            "audit": audit,
            "joint": score(d, joint),
            "person": score(d, schemes["person"]),
            "interior": score(d, joint, ~endpoints),
            "edges": score(d, joint, endpoints),
            "joint_by_ratio": summaries(d, joint),
            "four_minus_one_point_five": {
                k: differences(d, p) for k, p in schemes.items()
            },
        }
    )


def run(folder: Path, check: bool):
    t, audit = data.load(folder)
    result = study(fit.batch(t), audit)
    text = (
        json.dumps(
            result, indent=2, allow_nan=False, sort_keys=True, ensure_ascii=False
        )
        + "\n"
    )
    if check:
        if text != FILE.read_text(encoding="utf-8"):
            raise ValueError("Study output has changed")
    else:
        FILE.write_text(text, encoding="utf-8")
    print(
        "Primary comparison, Command minus Context",
        result["joint"]["q"]["initial"]["changes"]["command-context"],
    )
    print("Verified" if check else "Wrote", FILE.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    run(args.source, args.check)
