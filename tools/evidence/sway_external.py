"""Cross-laboratory replication with pre-specified Delft standing recordings."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import sway_delft as delft
    from .sway_score import paired
    from .sway_transfer import HEAD, MODELS, SEED, train
else:
    import sway_delft as delft
    from sway_score import paired
    from sway_transfer import HEAD, MODELS, SEED, train

REPORT = Path(__file__).with_name("sway_external.json")
TRAINING = Path(__file__).with_name("sway_fit.json")
ORIGINAL = Path(__file__).with_name("sway_results.json")
METHODS = (*MODELS, "hold", "velocity")
CONDITIONS = ("V", "NV")
DELAYS = (0, 2)


def predict(data, origins, weights, delay=0):
    issue = origins - delay
    if issue.min() < 32 or issue.max() >= len(data) or delay not in DELAYS:
        raise ValueError("Invalid forecast origin or delay")
    current = data[issue]
    head = current[:, HEAD]
    predictions = {}
    for name, (axes, lags) in MODELS.items():
        features = np.concatenate(
            [(current - data[issue - lag])[:, axes] for lag in lags], axis=1
        )
        predictions[name] = head + features @ weights[name]
    predictions["hold"] = head
    dv = head - data[issue - 5][:, HEAD]
    predictions["velocity"] = head + dv * ((5 + delay) / 5)
    return predictions


def trial_losses(data, origins, weights, delay):
    predictions = predict(data, origins, weights, delay)
    future = data[origins + 5][:, HEAD]
    sse = np.array([np.square(predictions[name] - future).sum() for name in METHODS])
    if not np.isfinite(sse).all():
        raise ValueError("Invalid errors")
    return len(origins), sse


def pooled(trials):
    """Each origin gets the same weight within a person and condition."""
    n = sum(count for count, _ in trials)
    return np.sqrt(sum(row for _, row in trials) / n)


def two_sided_sign(differences):
    n = int(np.count_nonzero(differences))
    m = int(np.count_nonzero(differences < 0))
    tail = sum(math.comb(n, k) for k in range(min(m, n - m) + 1))
    return min(1.0, 2 * tail / (2**n))


def compare(trials):
    participants = np.stack([pooled(group) for group in trials])
    n = len(participants)
    if n < 2:
        raise ValueError("Insufficient participant coverage")
    joint = participants[:, METHODS.index("joint")]
    dense = participants[:, METHODS.index("dense_head")]
    delta = joint - dense
    loo = (delta.sum() - delta) / (n - 1)
    rng = np.random.default_rng(SEED)
    summary = paired(delta, rng.integers(0, n, size=(20000, n)))
    summary.update(
        median_mm=round(float(np.median(delta)), 6),
        leave_one_out_mean_mm=[round(float(fn(loo)), 6) for fn in (min, max)],
        ties=int((delta == 0).sum()),
        two_sided_sign_p=two_sided_sign(delta),
    )
    return {
        "people": n,
        "rms_mm": dict(
            zip(METHODS, participants.mean(axis=0).round(6).tolist(), strict=True)
        ),
        "joint_minus_dense_head": summary,
    }


def evaluate(pds, cache):
    # Only the original development trials enter train(). The second
    # argument to this routine never contributes to a fitted parameter.
    fit_hash = hashlib.sha256(TRAINING.read_bytes()).hexdigest()
    if fit_hash != json.loads(ORIGINAL.read_bytes())["fit_sha256"]:
        raise ValueError("Original PDS fit changed")
    weights = train(pds)
    fingerprint = hashlib.sha256()
    for delay in DELAYS:
        for name in MODELS:
            fingerprint.update(np.asarray(weights[delay][name], dtype="<f8").tobytes())
    records = delft.records((cache / "delft.tail").read_bytes())
    groups = defaultdict(lambda: defaultdict(list))
    source = hashlib.sha256()
    coverage = {
        c: Counter(selected=0, included=0, possible=0, discarded=0, forecasts=0)
        for c in CONDITIONS
    }
    exclusions = defaultdict(Counter)
    for r in records:
        data, reason, checksum = delft.read(cache, r)
        source.update(bytes.fromhex(checksum))
        c = r.condition
        totals = coverage[c]
        totals["selected"] += 1
        possible = max(0, len(data) - 39)
        totals["possible"] += possible
        if reason:
            totals["discarded"] += possible
            exclusions[c][reason] += 1
            continue
        origins = delft.origins(data)
        if len(origins) < delft.MIN_ORIGINS:
            raise ValueError("Cache inconsistent with coverage rules")
        totals["included"] += 1
        totals["forecasts"] += len(origins)
        totals["discarded"] += possible - len(origins)
        for delay in DELAYS:
            groups[c, delay][r.person].append(
                trial_losses(data, origins, weights[delay], delay)
            )
    report = {
        "fit_sha256": fit_hash,
        "regressions_sha256": fingerprint.hexdigest(),
        "external_directory": delft.DIRECTORY,
        "external_members_sha256": source.hexdigest(),
        "coverage": {
            c: {**coverage[c], "exclusions": dict(exclusions[c])} for c in CONDITIONS
        },
        "delay_0_ms": {},
        "delay_100_ms": {},
    }
    for delay in DELAYS:
        for c in CONDITIONS:
            people = groups[c, delay]
            trials = [people[k] for k in sorted(people)]
            report[f"delay_{50 * delay}_ms"][c] = compare(trials)
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("pds", type=Path, help="PDS development cache")
    cli.add_argument("cache", type=Path, help="Delft marker cache")
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    report = evaluate(args.pds, args.cache)
    content = json.dumps(report, allow_nan=False, indent=2) + "\n"
    if args.check:
        if content != REPORT.read_text():
            raise ValueError("External report changed")
    else:
        REPORT.write_text(content)
    print("Coverage", report["coverage"])
    print("Primary", report["delay_0_ms"]["V"])
