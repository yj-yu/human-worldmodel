"""Score every recipient and donor combination from frozen age weights."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import night_age as age
else:
    import night_age as age

base = age.base
data = age.data
k = age.k
DIGEST = "872d4ec633ad312df941b2d826db3eda9bf72d4ec68da95ed93e568a2de78af8"
REF = "552ac25ec96ade00fdeae6ea0b5e4623ca06ae75"
OUT = Path(__file__).with_name("night_age_results.json")


def frozen():
    raw = age.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Age fit changed")
    return json.loads(raw)


def reassignment(matrix):
    """Reduce over people on each axis, retaining simulation blocks."""
    n, m, _ = matrix.shape
    if n != m or n < 2:
        raise ValueError("Expected the same people on both axes")
    matched = matrix[np.arange(n), np.arange(n)]
    permuted = matrix.mean(axis=1)
    return matched, permuted


def estimate(matrix, plain):
    matched, permuted = reassignment(matrix)
    delta = matched - permuted
    n = len(delta)
    ix = np.arange(n)
    boot = np.random.default_rng(4943).integers(n, size=(5000, n))
    # The same multiset of indices supplies recipient and donor weights.
    s = matrix.mean(axis=2)
    truth = np.diag(s)
    weights = np.zeros((len(boot), n))
    np.add.at(weights, (np.arange(len(boot))[:, None], boot), 1 / n)
    boot_delta = weights @ truth - ((weights @ s) * weights).sum(axis=1)
    rng = np.random.default_rng(41678)
    shuffled = rng.permuted(np.broadcast_to(ix, (19999, n)), axis=1)
    sims = s[ix, shuffled].mean(axis=1)
    p = (1 + int(np.sum(sims <= truth.mean() + 1e-12))) / 20000
    block = delta.mean(axis=0)
    return {
        "age_free": float(plain.mean()),
        "matched": float(matched.mean()),
        "permuted": float(permuted.mean()),
        "assignment": float(delta.mean()),
        "interval": list(map(float, np.percentile(boot_delta, [2.5, 97.5]))),
        "permutation_p": p,
        "mc_se": float(block.std(ddof=1) / np.sqrt(len(block)))
        if len(block) > 1
        else None,
        "better_than_random_mean": int((delta.mean(axis=1) < 0).sum()),
        "matched_minus_free": base.paired(matched - plain, boot),
        "permuted_minus_free": base.paired(permuted - plain, boot),
    }


def point(matrix, plain, actual):
    # Absolute error of each participant's across-night average, weighted
    # equally across people. Average losses, not forecasts, over donors.
    matched, _ = reassignment(matrix)
    return {
        "observed": float(actual.mean()),
        "age_free": float(plain.mean()),
        "matched": float(matched.mean()),
        "permuted": float(matrix.mean()),
        "age_free_mae": float(np.abs(plain - actual).mean()),
        "matched_mae": float(np.abs(matched - actual).mean()),
        "permuted_mae": float(np.abs(matrix - actual[:, None, :]).mean()),
    }


def cues(nights):
    lookup = {}
    for night in nights:
        if lookup.setdefault(night.person, night.age) != night.age:
            raise ValueError("Inconsistent age")
    return lookup


def cohort(nights, raw, scope):
    ages = cues(nights)
    masks = {
        "all": lambda _: True,
        "complete": lambda n: n.known == data.SCORED,
        "in_range": lambda n: 25 <= n.age <= 95,
    }
    keep = [masks[scope](n) for n in nights]
    ids = sorted({n.person for n, v in zip(nights, keep, strict=True) if v})
    columns = [age.bucket(ages[x]) for x in ids]
    mix = base.participants(nights, keep)

    def arrays(name):
        return np.stack([mix @ raw[c][name] for c in columns], axis=1), mix @ raw[None][
            name
        ]

    scores = {metric: estimate(*arrays(metric)) for metric in base.TARGETS}
    minutes = {
        s: point(*arrays("minutes_" + s), mix @ raw[None]["actual_minutes_" + s])
        for s in data.STAGES
    }
    return {
        "people": len(ids),
        "nights": sum(keep),
        "scores": scores,
        "minutes": minutes,
    }


def evaluate(directory):
    coefficients = frozen()
    samples = {g: data.read(directory, g)[0] for g in ("home", "hospital")}
    obs = {g: k.design(nights, data.SCORED) for g, nights in samples.items()}
    buckets = sorted({age.bucket(n.age) for nights in samples.values() for n in nights})
    u = np.random.default_rng(804377).random((data.SCORED, base.DRAWS))
    rows = {g: {} for g in samples}
    for i, yrs in enumerate([None, *buckets]):
        print("Forecast matrix", i + 1, "of", len(buckets) + 1, flush=True)
        model = base.trained() if yrs is None else age.generator(coefficients, yrs)
        paths = model.draws("memory", u)
        for g, target in obs.items():
            short = base.observed_scores(target, model.observe("memory", target))
            rows[g][yrs] = short | base.autonomous(paths, target.label)
    result = {"fit": REF, "base": base.WEIGHT_REF, "paths": base.DRAWS}
    for g, nights in samples.items():
        result[g] = {
            scope: cohort(nights, rows[g], scope)
            for scope in ("all", "complete", "in_range")
        }
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("directory", type=Path)
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    payload = (
        json.dumps(base.snapshot(evaluate(args.directory)), allow_nan=False, indent=2)
        + "\n"
    )
    if args.write:
        OUT.write_text(payload)
    elif OUT.read_text() != payload:
        raise SystemExit("Age scores changed")
    print("Verified paired comparison")
