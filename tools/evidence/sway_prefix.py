"""A fixed 20 s calibration on the previously unused TU Delft lean tasks.

Versioned design: SWAY_PREFIX_PROTOCOL.md. All fitted multivariate weights
come from the PDS training data. Each scalar uses a specified history only.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import sway_delft as delft
    from .sway_external import pooled, predict, two_sided_sign
    from .sway_score import paired
    from .sway_transfer import SEED, train
else:
    import sway_delft as delft
    from sway_external import pooled, predict, two_sided_sign
    from sway_score import paired
    from sway_transfer import SEED, train

REPORT = Path(__file__).with_name("sway_prefix.json")
METHODS = ("prefix", "half", "dense_head", "joint", "switch", "others", "personal")
CUT = 400
MIN_TRAIN = 180
MIN_EVAL = 1000


def coefficient(pair):
    """Least squares on two vector components with a shared convex weight."""
    numerator, denominator = pair
    if not np.isfinite(pair).all() or denominator < 0:
        raise ValueError("Invalid prefix moments")
    if denominator < 1e-12:
        return 0.5
    return float(np.clip(numerator / denominator, 0, 1))


def errors(y, t, weights):
    p = predict(y, t, weights)
    # e is the signed error of H. A convex combination has error e-aD.
    return y[t + 5, 4:] - p["dense_head"], p["joint"] - p["dense_head"]


def moments(e, d):
    return np.array([(d * e).sum(), (d * d).sum()])


def reference(cache, tail, weights):
    by = defaultdict(list)
    sources = hashlib.sha256()
    n = 0
    for r in delft.records(tail):
        y, reason, checksum = delft.read(cache, r)
        sources.update(bytes.fromhex(checksum))
        if reason:
            continue
        t = delft.origins(y)
        by[r.person].append(moments(*errors(y, t, weights)))
        n += len(t)
    ref = json.loads(REPORT.with_name("sway_external.json").read_text())
    if sources.hexdigest() != ref["external_members_sha256"] or n != sum(
        r["forecasts"] for r in ref["coverage"].values()
    ):
        raise ValueError("Expected the frozen preferred-posture cache")
    stats = {k: np.sum(rows, axis=0) for k, rows in by.items()}
    return {
        p: (
            coefficient(sum(s for q, s in stats.items() if q != p)),
            coefficient(stats[p]),
        )
        for p in stats
    }


def partition(y):
    t = delft.origins(y)
    return t[t + 5 < CUT], t[t - 34 >= CUT]


def estimate(y, prefix, weights, others, personal):
    if len(prefix) < MIN_TRAIN or prefix.max() + 5 >= CUT:
        raise ValueError("Calibration must end in the first 20 s")
    e, d = errors(y[:CUT], prefix, weights)
    a = coefficient(moments(e, d))
    j, h = np.square(e - d).sum(), np.square(e).sum()
    switch = 1.0 if j < h else 0.0 if h < j else 0.5
    return np.array([a, 0.5, 0, 1, switch, others, personal])


def loss(y, suffix, weights, blend):
    if len(suffix) < MIN_EVAL or suffix.min() - 34 < CUT:
        raise ValueError("Scoring history touches calibration")
    e, d = errors(y, suffix, weights)
    sse = np.array([np.square(e - a * d).sum() for a in blend])
    if not np.isfinite(sse).all():
        raise ValueError("Invalid forecast error")
    return (len(suffix), sse)


def describe(rows):
    """Rows are people. Each row contains one RMSE per method."""
    v = np.asarray(rows)
    mean = v.mean(axis=0)
    result = {
        "people": len(v),
        "rms_mm": dict(zip(METHODS, mean.round(6).tolist(), strict=True)),
    }
    result["prefix_minus_half_mm"] = round(float(mean[0] - mean[1]), 6)
    if len(v) >= 5:
        rng = np.random.default_rng(SEED)
        resamples = rng.integers(0, len(v), size=(20000, len(v)))
        deltas = {}
        for j, key in enumerate(METHODS[1:], 1):
            diff = v[:, 0] - v[:, j]
            deltas[key] = {
                **paired(diff, resamples),
                "ties": int((diff == 0).sum()),
                "median_mm": round(float(np.median(diff)), 6),
                "two_sided_sign_p": two_sided_sign(diff),
            }
        result["prefix_minus"] = deltas
    return result


def aggregate(measures):
    levels = delft.TASKS
    scores = {(k, p): pooled(rows) for (k, p), rows in measures.items() if rows}
    ids = {k: {p for (c, p) in scores if c == k} for k in levels}
    # A person with fewer repetitions still contributes exactly one
    # value per task. Use all eligible people in the secondary tables.
    common = sorted(set.intersection(*ids.values()))
    by = {
        k: describe([scores[k, p] for p in sorted(ids[k])]) if ids[k] else {"people": 0}
        for k in levels
    }
    primary = (
        describe([np.mean([scores[k, p] for k in levels], axis=0) for p in common])
        if common
        else {"people": 0}
    )
    return common, primary, by


def evaluate(pds, cache):
    weights = train(pds)[0]
    tail = (cache / "delft.tail").read_bytes()
    calibration = reference(cache, tail, weights)
    source = hashlib.sha256()
    excluded = defaultdict(Counter)
    coverage = {
        k: Counter(selected=0, included=0, prefix=0, suffix=0) for k in delft.TASKS
    }
    observations = defaultdict(list)
    chosen = defaultdict(list)
    for r in delft.records(tail, prescribed=True):
        k, p = r.condition, r.person
        y, reason, checksum = delft.read(cache, r)
        source.update(bytes.fromhex(checksum))
        coverage[k]["selected"] += 1
        if not reason:
            prefix, suffix = partition(y)
            if len(prefix) < MIN_TRAIN:
                reason = "short prefix"
            elif len(suffix) < MIN_EVAL:
                reason = "short scoring interval"
        if reason:
            excluded[k][reason] += 1
            continue
        blend = estimate(y, prefix, weights, *calibration[p])
        observations[k, p].append(loss(y, suffix, weights, blend))
        chosen[p].append(blend[0])
        coverage[k].update(included=1, prefix=len(prefix), suffix=len(suffix))
    keep, primary, by = aggregate(observations)
    alpha = np.array([a for p in keep for a in chosen[p]])
    return {
        "prescribed_members_sha256": source.hexdigest(),
        "coverage": {
            k: {**v, "exclusions": dict(excluded[k])} for k, v in coverage.items()
        },
        "primary": primary,
        "joint_weight": {
            "trials": len(alpha),
            "zero": int(sum(alpha == 0)),
            "one": int(sum(alpha == 1)),
            "quartiles": np.percentile(alpha, [25, 50, 75]).round(6).tolist()
            if len(alpha)
            else [],
        },
        "by_level": by,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("pds", type=Path)
    cli.add_argument("cache", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    report = evaluate(args.pds, args.cache)
    content = json.dumps(report, allow_nan=False, indent=2) + "\n"
    if args.check:
        if REPORT.read_text() != content:
            raise ValueError("Stale calibration result")
    else:
        REPORT.write_text(content)
    print("Primary", report["primary"])
    print("Weights", report["joint_weight"])
