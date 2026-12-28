"""Estimate transfer across two known walking conditions in held-out people.

See SOLE_PATH_PROTOCOL.md. No identity, observation or pass-level prediction
is exported. Only population trajectories and aggregate errors leave memory.
"""

from __future__ import annotations

import argparse
import json

import numpy as np

if __package__:
    from . import sole_path_data as source
else:
    import sole_path_data as source

N = 2000
OUTPUT = source.HERE / "sole_path_results.json"
MODEL = source.HERE / "sole_path_model.json"


def slope(weights, x, y):
    """One coefficient per fold, pooled over all coordinates and times.

    Each row excludes all copies of the corresponding person.
    E[<X,Y>] - <E[X],E[Y]> avoids an n*n*times*2 deviation tensor.
    """
    mx, my = weights @ x, weights @ y
    cross = weights @ (x * y).sum(axis=1) - (mx * my).sum(axis=1)
    total = weights @ (x * x).sum(axis=1)
    ss = np.maximum(0, total - (mx * mx).sum(axis=1))
    # Ignore residual rounding error when training curves coincide.
    ratio = np.divide(cross, ss, out=np.zeros_like(cross), where=ss > 1e-12 * total)
    return np.clip(ratio, 0, 1)[:, None]


def fit(x, y, counts=None, *, primary=False):
    """Return held-out paths for each unique identity and fold coefficients."""
    if x.shape != y.shape or x.ndim != 3 or x.shape[-1] != 2 or not x.shape[1]:
        raise ValueError("Expected paired two-coordinate curves")
    if not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Incomplete paired paths")
    size = len(x)
    if counts is None:
        counts = np.ones(size)
    counts = np.asarray(counts)
    if (
        counts.shape != (size,)
        or not np.isfinite(counts).all()
        or np.any(counts < 0)
        or np.count_nonzero(counts) < 3
    ):
        raise ValueError("Need three or more distinct people")
    weights = (1 - np.eye(size)) * counts
    weights /= weights.sum(axis=1, keepdims=True)
    a, b = x.reshape(size, -1), y.reshape(size, -1)
    mx, my = weights @ a, weights @ b
    d = a - mx
    alpha = slope(weights, a, b)
    predictions = {"mean": my, "fit": my + alpha * d}
    coefficients = {"fit": alpha[:, 0]}
    if not primary:
        ax, ay = x.mean(axis=1, keepdims=True), y.mean(axis=1, keepdims=True)
        level = slope(weights, ax[:, 0], ay[:, 0])
        shape = slope(weights, (x - ax).reshape(size, -1), (y - ay).reshape(size, -1))
        translation = level[:, None] * (ax[:, 0] - weights @ ax[:, 0])[:, None, :]
        deviation = d.reshape(x.shape)
        change = shape[:, None] * (deviation - deviation.mean(axis=1, keepdims=True))
        predictions.update(
            copy=a,
            half=my + 0.5 * d,
            full=my + d,
            shift=my.reshape(x.shape) + translation,
            shape=my.reshape(x.shape) + change,
            both=my.reshape(x.shape) + translation + change,
        )
        coefficients.update(shift=level[:, 0], shape=shape[:, 0])
    return {k: v.reshape(x.shape) for k, v in predictions.items()}, coefficients


def mse(errors):
    return np.mean(np.sum(errors**2, axis=2), axis=1)


def metrics(errors):
    squared = mse(errors)
    offset = errors.mean(axis=1, keepdims=True)
    translation = mse(offset)
    shape = mse(errors - offset)
    if not np.allclose(squared, translation + shape, atol=1e-10, rtol=1e-10):
        raise ValueError("Inconsistent error decomposition")
    components = np.sqrt((errors**2).mean(axis=1)).mean(axis=0)
    return {
        "loss": np.sqrt(squared).mean(),
        "forward": components[0],
        "medial": components[1],
        "mse": squared.mean(),
        "offsetMse": translation.mean(),
        "shapeMse": shape.mean(),
    }


def deltas(x, y, weights=None, *, primary=False):
    phat, _ = fit(x, y, weights, primary=primary)
    baseline = np.sqrt(mse(phat["mean"] - y))
    return {
        k: np.average(np.sqrt(mse(p - y)) - baseline, weights=weights)
        for k, p in phat.items()
        if k != "mean"
    }


def resample(x, y, side, rounds=N):
    rng = np.random.default_rng(20261228 + source.SIDES.index(side))
    n = len(x)
    rows = []
    for _ in range(rounds):
        counts = np.bincount(rng.integers(0, n, n), minlength=n)
        if np.count_nonzero(counts) < 3:
            continue
        rows.append(deltas(x, y, counts))
    if not rows:
        raise ValueError("Empty bootstrap")
    return rounds - len(rows), {k: np.percentile([r[k] for r in rows], (2.5, 97.5)) for k in rows[0]}


def shuffle(x, y, side, rounds=N):
    rng = np.random.default_rng(20261230 + source.SIDES.index(side))
    observed = deltas(x, y, primary=True)["fit"]
    chance = [deltas(x[rng.permutation(len(x))], y, primary=True)["fit"] for _ in range(rounds)]
    count = int(np.count_nonzero(np.asarray(chance) <= observed))
    return {"moreFavourableOrTied": count, "rounds": rounds, "fraction": (count + 1) / (rounds + 1)}


def evaluate(x, y, side, rounds=0):
    out = {"people": len(x)}
    if len(x) < 10:
        return out
    models, coeff = fit(x, y)
    base = mse(models["mean"] - y)
    out["errors"] = {}
    for key, p in models.items():
        row = metrics(p - y)
        if key != "mean":
            row["gainCount"] = int((mse(p - y) < base).sum())
            row["delta"] = row["loss"] - out["errors"]["mean"]["loss"]
        out["errors"][key] = row
    out["slopeMinMedianMax"] = {k: np.percentile(a, [0, 50, 100]) for k, a in coeff.items()}
    if rounds:
        skipped, intervals = resample(x, y, side, rounds)
        out["bootstrap"] = {"skipped": skipped, "rounds": rounds}
        for k, interval in intervals.items():
            out["errors"][k]["interval"] = interval
        out["permutation"] = shuffle(x, y, side, rounds)
    return out


def people(groups, tag, side):
    x, y = (groups[tag, side, k] for k in source.CONDITIONS)
    return set(x).intersection(y)


def cohort(groups, tag, side, ids=None, *, first=False, rounds=0):
    common = people(groups, tag, side) if ids is None else ids
    means = []
    passes = []
    for kind in source.CONDITIONS:
        group = groups[tag, side, kind]
        curves = []
        count = 0
        for person in sorted(common):
            trials = group[person][:1] if first else group[person]
            count += len(trials)
            curves.append(np.mean([s.path for s in trials], axis=0))
        means.append(np.asarray(curves))
        passes.append(count)
    return {"passes": passes, **evaluate(*means, side, rounds)}


def profile(group):
    record = {"people": len(group), "passes": sum(map(len, group.values()))}
    if len(group) < 5:
        return record
    means = []
    for field in ("path", "loads", "span", "speed", "seconds"):
        values = np.array(
            [np.mean([getattr(s, field) for s in trials], axis=0) for trials in group.values()]
        )
        if values.ndim == 1:
            record[field] = values.mean()
        else:
            means.append(values)
    series = np.concatenate(means, axis=2)
    # Illustrative aligned trajectories. A mean coordinate need not
    # coincide with a participant or with the resultant of mean forces.
    q1, q3 = np.percentile(series, [25, 75], axis=0)
    for j, key in enumerate(("forward", "medial", "propulsion", "inward", "vertical")):
        record[key] = np.round(np.array([series.mean(axis=0)[:, j], q1[:, j], q3[:, j]]), 3).tolist()
    return record


def report(groups, screens, checks, rounds=N):
    results = {"plan": source.PLAN, "reference": dict(checks), "screen": {}, "curves": {}, "scores": {}}
    for key, counts in screens.items():
        results["screen"]["/".join(key)] = dict(counts)
    for side in source.SIDES:
        for kind in source.CONDITIONS:
            results["curves"][side + kind] = profile(groups["main", side, kind])
        ids = people(groups, "main", side).intersection(people(groups, "later", side))
        results["scores"][side] = {
            "main": cohort(groups, "main", side, rounds=rounds),
            "first": cohort(groups, "main", side, first=True),
            "strict": cohort(groups, "strict", side),
            "later": cohort(groups, "later", side),
            "matchedMain": cohort(groups, "main", side, ids),
            "matchedLater": cohort(groups, "later", side, ids),
        }
    return results


def plain(value):
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    if isinstance(value, (np.ndarray, list, tuple)):
        return [plain(v) for v in value]
    if isinstance(value, (float, np.floating)):
        return round(float(value), 6)
    return value


def frozen(groups, side):
    """Full-source coefficients and reference means for a second laboratory."""
    ids = sorted(people(groups, "main", side))
    if len(ids) < 10:
        raise ValueError("Insufficient paired training cohort")

    def average(kind):
        files = groups["main", side, kind]
        return np.stack([np.mean([s.path for s in files[i]], axis=0) for i in ids])

    x, y = map(average, source.CONDITIONS)

    def coefficient(a, b):
        u = a - a.mean(axis=0)
        v = b - b.mean(axis=0)
        denom = (u * u).sum()
        return float(np.clip((u * v).sum() / denom, 0, 1)) if denom > 1e-10 else 0.0

    s, t = x.mean(axis=1, keepdims=True), y.mean(axis=1, keepdims=True)
    return {
        "people": len(ids),
        "comfortable": x.mean(axis=0),
        "fast": y.mean(axis=0),
        "alpha": coefficient(x, y),
        "offset": coefficient(s, t),
        "shape": coefficient(x - s, y - t),
    }


def trained(groups):
    return {"plan": source.PLAN, "sides": {side: frozen(groups, side) for side in source.SIDES}}


def model_text(groups):
    return json.dumps(plain(trained(groups)), sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=source.Path)
    parser.add_argument("--check", action="store_true")
    opts = parser.parse_args()
    dataset = source.extract(opts.folder)
    summary = plain(report(*dataset))
    model = model_text(dataset[0])
    raw = json.dumps(summary, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n"
    if opts.check:
        if MODEL.read_text(encoding="utf-8") != model:
            raise SystemExit("Published source fit differs")
        if OUTPUT.read_text(encoding="utf-8") != raw:
            raise SystemExit("Aggregate report differs")
    else:
        OUTPUT.write_text(raw, encoding="utf-8")
        MODEL.write_text(model, encoding="utf-8")
    for side, studies in summary["scores"].items():
        print(side, studies["main"])


if __name__ == "__main__":
    main()
