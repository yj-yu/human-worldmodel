"""Apply the frozen Luxembourg model to the WBDS overground component.

See SOLE_TRANSFER_PROTOCOL.md. Only aggregate results are kept.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import sole_transfer_data as data, sole_path as train
else:
    import sole_transfer_data as data
    import sole_path as train


PLAN = "7729a51d0b80cb4884b156fa1996f22f7b4a2ffb"
DIGEST = "e9df16fbe336941fe039268873631ebedc8bfe2f71512b3e53317ccbab1ad5c8"
OUTPUT = Path(__file__).with_name("sole_transfer_results.json")
DRAWS = 10000


def load(file=train.MODEL):
    body = file.read_bytes()
    if hashlib.sha256(body).hexdigest() != DIGEST:
        raise ValueError("Expected the locked source model")
    frozen = json.loads(body)
    if frozen["plan"] != train.source.PLAN:
        raise ValueError("Wrong source plan")
    return frozen["sides"]


def paths(model, x, *, calibrated=None):
    """Make the primary prediction without access to any target outcomes."""
    if x.ndim != 3 or x.shape[1] not in (71, 81) or x.shape[-1] != 2 or not np.isfinite(x).all():
        raise ValueError("Expected complete 81- or 71-knot inputs")
    domain = slice(None) if x.shape[1] == 81 else train.source.HARD
    if calibrated is None:
        base = np.asarray(model["comfortable"])[domain]
        fast = np.asarray(model["fast"])[domain]
    else:
        base, fast = calibrated
    d = x - base
    level = d.mean(axis=1, keepdims=True)
    shift = model["offset"] * level
    shape = model["shape"] * (d - level)
    return {
        "mean": np.broadcast_to(fast, x.shape),
        "fit": fast + model["alpha"] * d,
        "copy": x,
        "half": fast + 0.5 * d,
        "full": fast + d,
        "shift": fast + shift,
        "shape": fast + shape,
        "both": fast + shift + shape,
    }


def calibrated(model, x, y):
    """Secondary comparison with access to OTHER WBDS participants' fast data."""

    def others(a):
        return (a.sum(axis=0) - a) / (len(a) - 1)

    return paths(model, x, calibrated=(others(x), others(y)))


def permute(x, y, frozen, side, rounds):
    # The fixed prediction for each comfortable path can be computed
    # before shuffling, without looking at any fast target.
    rng = np.random.default_rng(20270104 + train.source.SIDES.index(side))
    preds = paths(frozen, x)["fit"]
    distances = np.sqrt(np.mean(np.sum((preds[:, None] - y[None, :]) ** 2, axis=-1), axis=-1))
    obs = np.diag(distances).mean()
    n = len(x)
    at_least = sum(distances[rng.permutation(n), np.arange(n)].mean() <= obs for _ in range(rounds))
    return {
        "permutations": rounds,
        "atLeast": int(at_least),
        "fraction": float((at_least + 1) / (rounds + 1)),
    }


def scores(predicted, y, side, rounds=0):
    losses = {k: np.sqrt(train.mse(p - y)) for k, p in predicted.items()}
    if rounds:
        rng = np.random.default_rng(20270102 + train.source.SIDES.index(side))
        indices = rng.integers(0, len(y), size=(rounds, len(y)))
    summary = {}
    for k, p in predicted.items():
        row = train.metrics(p - y)
        err = (p - y).mean(axis=(0, 1))
        row.update(forwardBias=err[0], medialBias=err[1])
        for baseline in ("mean", "half") if k == "fit" else ("mean",):
            if k == baseline:
                continue
            d = losses[k] - losses[baseline]
            compare = {"delta": d.mean(), "improved": int(np.count_nonzero(d < 0))}
            if rounds:
                compare["interval"] = np.percentile(d[indices].mean(axis=1), [2.5, 97.5])
            row["vs" + baseline.title()] = compare
        summary[k] = row
    return summary


def cohort(groups, ages, side, frozen, label, rounds=DRAWS):
    tag = label if label in data.GROUPS else "main"
    pairs = []
    sizes = []
    speeds = []
    for who, age in sorted(ages.items()):
        if label in ("Young", "Older") and age != label:
            continue
        rows = []
        for kind in ("C", "F"):
            seen = groups[tag, side, kind].get(who, [])
            if label == "first":
                seen = seen[:1]
            elif label == "inRange":
                seen = [p for p in seen if 1.6 <= p[1] <= 6.5]
            rows.append(seen)
        if all(rows):
            pairs.append([np.mean([s[0] for s in trial], axis=0) for trial in rows])
            sizes.append(list(map(len, rows)))
            speeds.append([np.mean([s[1] for s in trial]) for trial in rows])
    n = len(pairs)
    out = {"people": n}
    if n < 10:
        return out
    out["passes"] = np.sum(sizes, axis=0).tolist()
    out["speed"] = np.mean(speeds, axis=0)
    x, y = np.array(pairs).swapaxes(0, 1)
    main = label == "main"
    predicted = paths(frozen, x)
    out["errors"] = scores(predicted, y, side, rounds if main else 0)
    if main:
        out["bootstrap"] = rounds
        out["permutation"] = permute(x, y, frozen, side, rounds)
        out["calibrated"] = scores(calibrated(frozen, x, y), y, side)
        out["profiles"] = {
            k: np.mean(arr, axis=0)
            for k, arr in (("comfortable", x), ("fast", y), ("predicted", predicted["fit"]))
        }
        out["meanShift"] = {
            k: np.mean(arr - frozen[k], axis=(0, 1)) for k, arr in (("comfortable", x), ("fast", y))
        }
    return out


def report(groups, screens, ages, models, rounds=DRAWS):
    out = {"plan": PLAN, "model": DIGEST, "screen": {}, "scores": {}}
    for key, row in sorted(screens.items()):
        record = dict(row)
        record["people"] = len(groups[key])
        out["screen"]["/".join(key)] = record
    for side in train.source.SIDES:
        out["scores"][side] = {
            label: cohort(groups, ages, side, models[side], label, rounds)
            for label in ("main", "Young", "Older", "first", "inRange", "low", "strict")
        }
    return train.plain(out)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    models = load()
    results = report(*data.extract(args.folder), models)
    text = json.dumps(results, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n"
    if args.check:
        if text != OUTPUT.read_text(encoding="utf-8"):
            raise SystemExit("Aggregates differ")
    else:
        OUTPUT.write_text(text, encoding="utf-8")
    for side, arms in results["scores"].items():
        print(side, arms["main"]["people"], arms["main"].get("errors", {}).get("fit"))


if __name__ == "__main__":
    main()
