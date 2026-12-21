"""Compare matched visibility assignments in the same grouped test."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

if __package__:
    from . import composition_review as review
    from . import composition_score as score
    from . import log_pairing_train as train
else:
    import composition_review as review
    import composition_score as score
    import log_pairing_train as train

d, m = train.d, train.m
T, S, P = train.ARMS
SEED = 21902
OUTPUT = train.HERE / "log_pairing_results.json"


def predictions(w, net):
    x = m.assemble(w)
    tracks = {}
    for key in score.TRAJECTORIES:
        inputs = score.edit(x, key)
        tracks[key] = np.stack([m.predict([model], inputs) for model in net])
    tracks["D"] = score.additive(tracks)
    prefix = ~score.gates(w)["joint"]
    if np.max(np.abs(tracks["J"] - tracks["D"])[:, prefix], initial=0) > 1e-8:
        raise ValueError("Noncausal joint effect")
    result = {k: tracks[k].mean(0) for k in ("J", "D")}
    for i, seed in enumerate(m.SEEDS):
        result[str(seed)] = tracks["J"][i]
    return result


def grouped(w, root, arm):
    net_predictions = {}
    repeated = np.zeros_like(w.people)
    checked = 0
    worst = 0.0
    for k in range(7):
        net = train.restore(w, root, arm, k)
        test = m.split(w.people, k)[2]
        repeated[test] += 1
        group = w.subset(test)
        values = predictions(group, net)
        for key, row in values.items():
            if key not in net_predictions:
                net_predictions[key] = np.full(w.future.shape, np.nan)
            net_predictions[key][test] = row
        if arm in (T, S):
            which = train.source.categories(group.logs[:, 24:]) == 3
            check = review.replay(net, group.subset(which))["J"]
            checked += check.size
            worst = max(worst, float(np.abs(values["J"][which] - check).max()))
    if (repeated != 1).any() or any(
        not np.isfinite(x).all() for x in net_predictions.values()
    ):
        raise ValueError("Wrong prediction membership")
    if arm in (T, S) and (checked != 1494 * 24 * 2 or worst > 1e-4):
        raise ValueError("Independent prediction mismatch")
    return net_predictions, {"scalars": checked, "max": worst}


def verify(w, predicted, expected):
    """Independent bin selection and nested aggregation by whole origin."""
    grouped = defaultdict(list)
    n = pairs = 0
    for i, person in enumerate(w.people):
        meals = activity = False
        differences = []
        for j, z in enumerate(w.logs[i, 24:]):
            meals |= bool(z[2])
            activity |= any(z[6:11])
            target = w.readings[i, j + 24]
            if meals and activity and np.isfinite(target).all():
                a, b = [np.abs(predicted[k]["J"][i, j] - target) for k in (T, S)]
                differences.append(a - b)
        if differences:
            n += 1
            pairs += len(differences)
            grouped[person].append(np.mean(differences, axis=0))
    table = np.array([np.mean(grouped[k], axis=0) for k in sorted(grouped)])
    actual = np.column_stack([table, (table / [20, 15]).mean(1)])
    if (n, pairs, len(table)) != (1494, 15178, 55) or not np.allclose(
        actual, expected, atol=1e-9, rtol=0
    ):
        raise ValueError("Primary check failed")
    return actual.mean(0)


def interval(diff):
    return {
        k: score.study.contrast(z, seed=SEED)
        for k, z in zip(score.SIGNALS, diff.T, strict=True)
    }


def cell(w, y, mask, *, primary=False):
    rows = {}
    cost = {}
    for arm in train.ARMS:
        rows[arm], cost[arm] = score.cell(w, y[arm], mask)
    result = {k: rows[T][k] for k in ("people", "origins", "pairs")}
    if result["people"] < 5:
        return result
    result["mae"] = {k: rows[k]["mae"]["J"] for k in train.ARMS}
    diff = cost[T]["J"] - cost[S]["J"]
    result["change"] = interval(diff)
    if primary:
        result["independent"] = verify(w, y, diff)
        result["by_seed"] = {}
        for seed in m.SEEDS:
            per = []
            for arm in (T, S):
                z = y[arm][str(seed)]
                _, e = score.cell(w, {"J": z, "D": z}, mask, context=True)
                per.append(e["J"])
            result["by_seed"][str(seed)] = interval(per[0] - per[1])
        result["relative_to_plain"] = {
            arm: interval(cost[arm]["J"] - cost[P]["J"]) for arm in (T, S)
        }
        delta = {arm: c["J"] - c["D"] for arm, c in cost.items()}
        result["interaction_cost"] = {
            arm: interval(shift) for arm, shift in delta.items()
        }
        result["interaction_change"] = interval(delta[T] - delta[S])
        result["interaction"] = {arm: row["interaction"] for arm, row in rows.items()}
        result["additive_mae"] = {arm: row["mae"]["D"] for arm, row in rows.items()}
    return result


def run(w, root):
    if train.describe(w, root) != json.loads(train.MANIFEST.read_bytes()):
        raise ValueError("Changed grouped models")
    doc = {
        "plan": train.PLAN,
        "fits": train.source.digest(train.MANIFEST),
        "seed": SEED,
        "order": list(score.SIGNALS),
        "review": {},
    }
    estimates = {}
    for arm in train.ARMS:
        estimates[arm], checks = grouped(w, root, arm)
        if arm in (T, S):
            doc["review"][arm] = checks
        print(arm, checks, flush=True)
    doc["trajectory"] = {
        name: cell(w, estimates, gate, primary=name == "joint")
        for name, gate in score.gates(w).items()
    }
    doc["endpoints"] = {}
    for j in score.END:
        category = train.source.categories(w.logs[:, 24 : 24 + j + 1])
        doc["endpoints"][str((j + 1) * 5)] = {
            name: cell(
                w, estimates, (category == i)[:, None] & (np.arange(d.STEPS) == j)
            )
            for i, name in enumerate(("neither", "meal", "motion", "both"))
        }
    return score.scores.clean(doc)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("scratch", type=Path)
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument("--check", action="store_true")
    flags.add_argument("--write", action="store_true")
    args = parser.parse_args()
    w, _ = d.brno(args.brno)
    doc = run(w, args.scratch)
    raw = json.dumps(doc, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(raw)
    elif args.check and OUTPUT.read_text() != raw:
        raise ValueError("Changed paired estimate")
    print(doc["trajectory"]["joint"]["change"])


if __name__ == "__main__":
    main()
