"""Evaluate frozen coefficients at five input budgets on WBDS slow walking.

Fukuchi, Fukuchi & Duarte (2018). Figshare 5722711 v6, CC BY 4.0.
The only outputs are aggregate counts and scores from SOLE_REPEAT_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import sole_repeat as fit, sole_transfer_data as data
    from .sole_path import plain
else:
    import sole_repeat as fit
    import sole_transfer_data as data
    from sole_path import plain

REVISION = "0c32179eae6d8af513c374b8c14c584c4a2c614c"
DIGEST = "744be9c599025e3e05d57bcfaca2864ca8ac60e44557529158a5601001773712"
OUTPUT = Path(__file__).with_name("sole_repeat_results.json")
KINDS = ("C", "S")
ROUNDS = 10000
PERMUTATIONS = 1000


def load(path=fit.MODEL):
    b = path.read_bytes()
    if hashlib.sha256(b).hexdigest() != DIGEST:
        raise ValueError("Expected the frozen Luxembourg estimates")
    model = json.loads(b)
    if model["plan"] != fit.PLAN:
        raise ValueError("The training protocol changed")
    return model["parameters"]


def extract(folder):
    groups = defaultdict(lambda: defaultdict(list))
    counts = defaultdict(Counter)
    for z, row in data.records(folder, second="S"):
        name = row["FileName"]
        kind = name[-8]
        speed = float(row["GaitSpeed(m/s)"]) * 3.6
        mass = float(row["Mass"])
        if not np.isfinite(mass) or mass <= 0:
            raise ValueError("Expected a mass in kilograms")
        mapping = {}
        for i, (side, col) in enumerate(data.LABELS):
            plates, splits, conflicts = data.plates(row[col], row[data.LABELS[1 - i][1]])
            counter = counts[side, kind]
            counter["passes"] += 1
            counter["splitTokens"] += splits
            counter["sharedPlates"] += conflicts
            counter["candidates"] += len(plates)
            if plates:
                mapping[side] = plates
            else:
                counter["noPlate"] += 1
        if not mapping:
            continue
        try:
            if not np.isfinite(speed) or speed <= 0:
                raise data.SKIP("speed")
            observation = data.read(z, name, mapping, sorted({n for ns in mapping.values() for n in ns}))
        except data.SKIP as reason:
            for side, numbers in mapping.items():
                counts[side, kind][str(reason)] += len(numbers)
            continue
        for side, numbers in mapping.items():
            counter = counts[side, kind]
            choices = {"all": [], "screened": []}
            for plate in numbers:
                try:
                    path = data.path(observation, side, plate, mass, "main")
                except data.SKIP as reason:
                    counter[str(reason)] += 1
                    continue
                choices["all"].append(path)
                if not fit.audit.outside(path):
                    choices["screened"].append(path)
            for tag, paths in choices.items():
                counter[tag + "Contacts"] += len(paths)
                if paths:
                    counter[tag + "Passes"] += 1
                    groups[tag, side, kind][row["Subject"]].append((np.mean(paths, axis=0), speed))
    return groups, counts


def rules(p, k):
    """All intercepts and slopes are independent of the outcome being predicted."""
    if k not in fit.BUDGETS:
        raise ValueError("Unknown pass count")
    x = np.asarray(p["comfortable"])
    y = np.asarray(p["slower"])
    weights = {
        "mean": 0.0,
        "half": 0.5,
        "full": 1.0,
        "fixed": p["fixed"],
        "adaptive": p["adaptive"][str(k)],
    }
    return {"copy": (np.zeros_like(x), 1.0), **{key: (y - a * x, a) for key, a in weights.items()}}


def moments(x):
    if x.ndim != 3 or x.shape[1:] != (81, 2) or len(x) < 2 or not np.isfinite(x).all():
        raise ValueError("Incomplete comfortable passes")
    mean = x.mean(axis=0)
    return mean, float(fit.inner(x - mean, x - mean).sum() / (len(x) - 1))


def components(x, y, p, k):
    """Expected squared loss under uniform sampling without replacement.

    The first component is the error at the full comfortable mean for the
    given rule. The second is the additional error from sampling k passes.
    """
    if k > len(x):
        raise ValueError("Too few passes")
    if y.shape != (81, 2) or not np.isfinite(y).all():
        raise ValueError("Incomplete slow target")
    mu, var = moments(x)
    result = {}
    for key, (b, a) in rules(p, k).items():
        delta = b + a * mu - y
        result[key] = (float(fit.inner(delta, delta)), a**2 * (1 / k - 1 / len(x)) * var)
    return result


def simulate(x, y, p, rng, draws):
    order = np.stack([rng.permutation(len(x))[: max(fit.BUDGETS)] for _ in range(draws)])
    out = {}
    for k in fit.BUDGETS:
        means = x[order[:, :k]].mean(axis=1)
        result = {}
        for name, (b, a) in rules(p, k).items():
            diff = b + a * means - y
            result[name] = np.sqrt(fit.inner(diff, diff)).mean()
        out[k] = result
    return out


def contrast(d, indices):
    return {
        "delta": d.mean(),
        "interval": np.percentile(d[indices].mean(axis=1), [2.5, 97.5]),
        "improved": int((d < 0).sum()),
    }


def score(groups, side, tag, p, rounds=ROUNDS, draws=PERMUTATIONS):
    a, b = [groups[tag, side, k] for k in KINDS]
    keys = sorted(key for key in a.keys() & b.keys() if len(a[key]) >= max(fit.BUDGETS))
    n = len(keys)
    if n < 10 or p["people"] < 10:
        return {"people": n}
    offset = 2 * fit.SCREENS.index(tag) + fit.source.SIDES.index(side)
    rng = np.random.default_rng(20270114 + offset)
    samples = np.random.default_rng(20270110 + offset).integers(0, n, size=(rounds, n))
    predictions = defaultdict(list)
    simulations = []
    for key in keys:
        x = np.stack([curve for curve, _ in a[key]])
        y = np.mean([curve for curve, _ in b[key]], axis=0)
        simulations.append(simulate(x, y, p, rng, draws))
        for k in fit.BUDGETS:
            predictions[k].append(components(x, y, p, k))

    results = {}
    changes = []
    gaps = []
    for k in fit.BUDGETS:
        models = {}
        losses = {}
        for name in rules(p, k):
            baseline, term = np.array([v[name] for v in predictions[k]]).T
            losses[name] = loss = baseline + term
            models[name] = {
                "allMean": baseline.mean(),
                "sampling": term.mean(),
                "expected": loss.mean(),
                "rms": np.sqrt(loss.mean()),
                "meanRoot": np.mean([v[k][name] for v in simulations]),
            }
        d = losses["adaptive"] - losses["fixed"]
        gap = losses["fixed"] - losses["copy"]
        results[str(k)] = {
            "models": models,
            "adaptiveMinusFixed": contrast(d, samples),
            "fixedMinusCopy": contrast(gap, samples),
        }
        changes.append(d)
        gaps.append(gap)
    return {
        **fit.summarize([a, b], keys),
        "bootstrap": rounds,
        "draws": draws,
        "budgets": results,
        "overall": contrast(np.mean(changes, axis=0), samples),
        "changeVsCopy": contrast(gaps[-1] - gaps[0], samples),
    }


def report(groups, counts, parameters):
    out = {
        "plan": fit.PLAN,
        "frozen": REVISION,
        "model": DIGEST,
        "counts": {"/".join(k): dict(row) for k, row in counts.items()},
        "scores": {
            tag: {s: score(groups, s, tag, parameters[tag][s]) for s in fit.source.SIDES}
            for tag in fit.SCREENS
        },
    }
    return plain(out)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    parameters = load()
    output = report(*extract(args.folder), parameters)
    text = json.dumps(output, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n"
    if args.check:
        if text != OUTPUT.read_text(encoding="utf-8"):
            raise SystemExit("Aggregate results differ")
    else:
        OUTPUT.write_text(text, encoding="utf-8")
    for tag, rows in output["scores"].items():
        for side, v in rows.items():
            print(tag, side, v["people"], v.get("overall"), v.get("changeVsCopy"))


if __name__ == "__main__":
    main()
