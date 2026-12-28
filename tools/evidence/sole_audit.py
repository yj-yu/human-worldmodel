"""Descriptive checks motivated by dispersion in the WBDS test.

See the last section of SOLE_TRANSFER.md, commit 3fc6674a. No contact is
reassigned and no parameters are fitted. The locked score stays intact.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import sole_transfer as transfer
else:
    import sole_transfer as transfer


TARGET = Path(__file__).with_name("sole_audit_results.json")
REFERENCE = "3fc6674aee23178cc196c3f909e7da0494eb8ac3"
data, train = transfer.data, transfer.train
SIZES = (1, 2, 3, 5, 8)
DRAWS = 1000


def outside(path):
    """Mid-support geometry only, without looking at discrepancies or predictions."""
    if path.shape != (81, 2) or not np.isfinite(path).all():
        raise ValueError("Expected a complete path")
    forward, medial = np.median(path[10:31], axis=0)
    return bool(forward < -50 or forward > 200 or abs(medial) > 60)


def relative(trial, side, a, b, xy):
    _, m, forward = trial
    origin, rotation, span = data.anchors(m, side, forward, a, b)
    return (xy - origin) @ rotation * (100 / span)


def audit(trial, side, plate, weight):
    g, _, _ = trial
    start, stop = data.contact(g["Fy" + str(plate)], 20, weight)
    xy = data.trace(g, plate, start, stop, False)
    path = relative(trial, side, start, stop, xy)
    if not outside(path):
        return path, "inside"
    other = "L" if side == "R" else "R"
    try:
        also = relative(trial, other, start, stop, xy)
    except data.SKIP:
        return path, "otherUnknown"
    return path, "neither" if outside(also) else "otherInside"


def extract(folder):
    people = defaultdict(lambda: defaultdict(list))
    labels = defaultdict(Counter)
    for z, row in data.records(folder):
        mapping = {}
        for i, (side, key) in enumerate(data.LABELS):
            plates, _, _ = data.plates(row[key], row[data.LABELS[1 - i][1]])
            if plates:
                mapping[side] = plates
        velocity = float(row["GaitSpeed(m/s)"])
        if not mapping or not (np.isfinite(velocity) and velocity > 0):
            continue
        name = row["FileName"]
        k = name[-8]
        try:
            trial = data.read(z, name, "RL", sorted({i for ids in mapping.values() for i in ids}))
        except data.SKIP:
            continue
        for side, numbers in mapping.items():
            raw, plausible = [], []
            for plate in numbers:
                try:
                    path, flag = audit(trial, side, plate, float(row["Mass"]))
                except data.SKIP:
                    continue
                labels[side, k][flag] += 1
                raw.append(path)
                if flag == "inside":
                    plausible.append(path)
            for name2, paths in [("all", raw), ("screen", plausible)]:
                if paths:
                    people[side, name2, k][row["Subject"]].append(np.mean(paths, axis=0))
    return people, labels


def repeat(groups, keys, model, y, side, draws=DRAWS):
    """Draw a random subset of passes per person without replacement in each draw.

    Keep one population, target and permutation per draw for every k.
    """
    if len(keys) < 10:
        return {"people": len(keys)}
    rng = np.random.default_rng(20270106 + train.source.SIDES.index(side))
    ranking = []
    for key in keys:
        m = len(groups[key])
        if m < max(SIZES):
            raise ValueError("Insufficient passes for a common set")
        ranking.append(np.stack([rng.permutation(m)[: max(SIZES)] for _ in range(draws)]))
    out = {"people": len(keys), "draws": draws, "bySize": {}}
    for k in SIZES:
        losses = defaultdict(list)
        for i, person in enumerate(keys):
            x = np.asarray(groups[person])[ranking[i][:, :k]].mean(axis=1)
            estimates = transfer.paths(model, x)
            for name in ("mean", "fit", "half", "copy"):
                losses[name].append(np.sqrt(train.mse(estimates[name] - y[i])))
        means = {name: np.mean(a, axis=0) for name, a in losses.items()}
        means["difference"] = means["fit"] - means["mean"]
        means["vsCopy"] = means["fit"] - means["copy"]
        out["bySize"][str(k)] = {
            name: [a.mean(), *np.percentile(a, [2.5, 97.5])] for name, a in means.items()
        }
    return out


def evaluate(groups, side, arm, model):
    a = "all" if arm == "median" else arm
    comfortable = groups[side, a, "C"]
    fast = groups[side, a, "F"]
    keys = sorted(comfortable.keys() & fast.keys())
    if len(keys) < 10:
        return {"people": len(keys)}
    reduce = np.median if arm == "median" else np.mean
    x, y = [np.array([reduce(g[key], axis=0) for key in keys]) for g in [comfortable, fast]]
    z = transfer.paths(model, x)
    summaries = transfer.scores(z, y, side)
    diff = np.sqrt(train.mse(z["fit"] - y)) - np.sqrt(train.mse(x - y))
    rng = np.random.default_rng(20270108 + train.source.SIDES.index(side))
    samples = rng.integers(0, len(keys), size=(10000, len(keys)))
    out = {
        "people": len(keys),
        "passes": [sum(len(g[key]) for key in keys) for g in (comfortable, fast)],
        "loss": {name: row["loss"] for name, row in summaries.items()},
        "fitMinusCopy": {
            "delta": diff.mean(),
            "interval": np.percentile(diff[samples].mean(axis=1), [2.5, 97.5]),
            "improved": int(np.sum(diff < 0)),
        },
        "fitMedian": np.median(np.sqrt(train.mse(z["fit"] - y))),
    }
    if arm != "median":
        eligible = [i for i, key in enumerate(keys) if len(comfortable[key]) >= max(SIZES)]
        out["repeat"] = repeat(comfortable, [keys[i] for i in eligible], model, y[eligible], side)
    return out


def report(groups, labels, models, reference):
    out = {"plan": REFERENCE, "screens": {}, "scores": {}}
    for side in train.source.SIDES:
        for k in "CF":
            key = side + "/" + k
            count = labels[side, k]
            if sum(count.values()) != reference["screen"]["main/" + key]["accepted"]:
                raise ValueError("The assigned contacts changed")
            out["screens"][key] = dict(count)
        scores = {
            arm: train.plain(evaluate(groups, side, arm, models[side]))
            for arm in ("all", "median", "screen")
        }
        main = reference["scores"][side]["main"]
        if scores["all"]["passes"] != main["passes"] or any(
            row["loss"] != scores["all"]["loss"][tag] for tag, row in main["errors"].items()
        ):
            raise ValueError("The original scores changed")
        out["scores"][side] = scores
    return out


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    reference = json.loads(transfer.OUTPUT.read_text(encoding="utf-8"))
    results = report(*extract(args.folder), transfer.load(), reference)
    text = json.dumps(results, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n"
    if args.check:
        if text != TARGET.read_text(encoding="utf-8"):
            raise SystemExit("Aggregates differ")
    else:
        TARGET.write_text(text, encoding="utf-8")
    print(results["screens"])


if __name__ == "__main__":
    main()
