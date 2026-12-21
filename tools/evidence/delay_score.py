"""Participant-level errors and schedule comparisons for DELAY_PROTOCOL.md."""

from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import delay_model as lag
    from . import delay_train as train
    from . import rollout_data as data
    from . import rollout_model as base
    from . import rollout_score as scores
    from . import rollout_train as original
else:
    import delay_model as lag
    import delay_train as train
    import rollout_data as data
    import rollout_model as base
    import rollout_score as scores
    import rollout_train as original

SEED = 20261226
EPS = 1e-8
AT = data.HISTORY
TASKS = ("glucose", "pulse")
MODELS = ("original", *lag.KINDS)
PARAMS = ("F", "H", "T", "lag15")
END = np.subtract(data.ENDPOINTS, 1)


@dataclass(frozen=True)
class Group:
    w: data.Windows
    recording: np.ndarray  # Anonymous index within this load
    step: np.ndarray  # Relative five-minute bin index

    def __post_init__(self):
        n = len(self.w.people)
        if (
            self.recording.shape != (n,)
            or self.step.shape != (n,)
            or self.w.logs.shape != (n, lag.N, len(data.COLUMNS))
            or self.w.readings.shape != (n, lag.N, 2)
            or not np.isfinite(self.w.logs).all()
        ):
            raise ValueError("Unaligned origins")
        for key in np.unique(self.recording):
            mask = self.recording == key
            if (
                len(np.unique(self.w.people[mask])) != 1
                or (np.diff(self.step[mask]) <= 0).any()
            ):
                raise ValueError("One chronological file at a time")

    def subset(self, mask):
        return Group(self.w.subset(mask), self.recording[mask], self.step[mask])

    def selection(self):
        meals = self.w.logs[:, :, 2] > 0
        next30 = meals[:, AT : AT + 6].any(axis=1)
        past30 = meals[:, AT - 6 : AT].any(axis=1)
        return {
            "meal": next30,
            "other": ~next30,
            "all": np.ones(len(next30), dtype=bool),
            "carry": past30 & ~meals[:, AT:].any(axis=1),
        }

    def pairs(self):
        chosen = self.selection()["meal"]
        groups = []
        for record in np.unique(self.recording):
            rows = np.where(chosen & (self.recording == record))[0]
            pairs = np.column_stack([rows[:-1], rows[1:]])
            groups.append(pairs[np.diff(self.step[rows]) >= data.STEPS])
        return np.concatenate(groups) if groups else np.empty((0, 2), int)


def load(path, external):
    locations = []

    def record(person, start, signals, _):
        offsets = data.origins(start, signals, Counter())
        locations.append((person, offsets))

    reader = data.external if external else data.brno
    w, counts = reader(path, on_session=record)
    rec = np.concatenate(
        [np.full(len(x), j, dtype=int) for j, (_, x) in enumerate(locations)]
    )
    steps = np.concatenate([x for _, x in locations])
    ids = np.concatenate([np.full(len(x), i, dtype=int) for i, x in locations])
    if not np.array_equal(ids, w.people):
        raise ValueError("Record alignment changed")
    return Group(w, rec, steps), counts


def model_files(folder, baseline, fold, stamp):
    standard = json.loads((baseline / f"fit-{fold}.json").read_text())
    if fold != standard["fold"] or standard.get("split_digest") != stamp:
        raise ValueError("Wrong original fold")
    weights, linear = original.restore(standard)
    learned = {"original": weights}
    for k in lag.KINDS:
        path = train.filename(folder, k, fold)
        learned[k] = train.restore(path, k, fold, stamp=stamp)
    return learned, linear


def inputs(x, model):
    return x if model == "original" else lag.augment(x, model)


def take(net, x):
    return base.predict(net, x)[:, END]


def predict(net, linear, x):
    """Use identical raw bins in all three models before feature expansion."""
    out = {}
    for mode in PARAMS:
        u = base.delayed_meals(x) if mode == "lag15" else x * base.policy(mode)
        if mode in linear:
            out["ridge_" + mode] = base.linear_predict(linear[mode], u)
        for k in MODELS:
            framed = inputs(u, k)
            if mode == "F":
                seeds = [take([weights], framed) for weights in net[k]]
                out[k + "_F"] = np.mean(seeds, axis=0)
                for s, row in zip(base.SEEDS, seeds, strict=True):
                    out[k + "_" + str(s)] = row
            else:
                out[k + "_" + mode] = take(net[k], framed)
    out["delay_off"] = take(net["delay"], lag.augment(x, "zero"))
    return out


def swap(x, pairs):
    """Create 1|2 and 2|1, changing only future food entries and their flags."""
    other = x[pairs].copy()
    for cols in (slice(2, 6), slice(12, 14)):
        other[:, :, AT:, cols] = other[:, ::-1, AT:, cols].copy()
    return other.reshape((-1, *x.shape[1:]))


def branches(actual, changed, last):
    """Second minus first, with last measurements tied to the original histories."""
    a = actual - last[:, :, None, :]
    b = changed - last[:, :, None, :]
    at1 = b[:, 0] - a[:, 0]
    at2 = a[:, 1] - b[:, 1]
    direct = a[:, 1] - a[:, 0]
    swapped = b[:, 1] - b[:, 0]
    effect = (at1 + at2) / 2
    if not np.allclose(effect, (direct - swapped) / 2, rtol=0, atol=1e-7):
        raise ArithmeticError("Crossed contrast")
    signs = np.stack([at1.mean(axis=1), at2.mean(axis=1)], axis=1)
    signs[np.abs(signs) <= EPS] = 0
    joint = np.sign(signs[:, 0]) * np.sign(signs[:, 1])
    return {"actual": direct, "swapped": swapped, "shared": effect}, joint


def paired(group, net, x, pred):
    pairs = group.pairs()
    if not len(pairs):
        return None
    w = group.w
    last = w.readings[pairs, AT - 1].astype(float)
    target = w.targets[pairs] - last[:, :, None, :]
    truth = target[:, 1] - target[:, 0]
    changed = swap(x, pairs)
    estimates = {"zero": np.zeros_like(truth)}
    directions = {}
    for k in MODELS:
        actual = pred[k + "_F"][pairs]
        crossed = take(net[k], inputs(changed, k)).reshape(actual.shape)
        paths, order = branches(actual, crossed, last)
        estimates.update({k + "_" + key: v for key, v in paths.items()})
        directions[k] = order
    return w.people[pairs[:, 0]], errors(estimates, truth), directions


def errors(estimates, truth):
    if truth.shape[1:] != (3, 2) or not np.isfinite(truth).all():
        raise ValueError("Need full endpoint set")
    if any(
        v.shape != truth.shape or not np.isfinite(v).all() for v in estimates.values()
    ):
        raise ValueError("Incomplete predictions")
    return {k: np.abs(v - truth) for k, v in estimates.items()}


def contrast(costs):
    n = len(costs)
    if n < 5 or costs.ndim != 1 or not np.isfinite(costs).all():
        raise ValueError("Need at least five people")
    rng = np.random.default_rng(SEED)
    sampled = costs[rng.integers(0, n, size=(10000, n))].mean(axis=1)
    removed = (costs.sum() - costs) / (n - 1)
    return {
        "change": costs.mean(),
        "limits": np.quantile(sampled, [0.025, 0.975]),
        "improved": int((costs < -EPS).sum()),
        "tied": int((np.abs(costs) <= EPS).sum()),
        "omission": [removed.min(), removed.max()],
    }


def summarize(ids, errs, comparisons):
    if len(np.unique(ids)) < 5:
        return {"omitted": "Fewer than five people"}
    means = {name: scores.person_mean(ids, v) for name, v in errs.items()}
    out = {"people": len(np.unique(ids)), "windows": len(ids)}
    for i, key in enumerate(TASKS):
        avg = {k: x[:, :, i].mean(axis=1) for k, x in means.items()}
        out[key] = {
            "mae": {k: v.mean() for k, v in avg.items()},
            "horizons": {k: v[:, :, i].mean(axis=0) for k, v in means.items()},
            "changes": {a + "-" + b: contrast(avg[a] - avg[b]) for a, b in comparisons},
        }
    return out


def concatenate(tables):
    return {key: np.concatenate([r[key] for r in tables]) for key in tables[0]}


def score_pairs(items):
    if not items:
        return {"omitted": "No nonoverlapping neighbors"}
    people = np.concatenate([v[0] for v in items])
    err = concatenate([v[1] for v in items])
    orders = concatenate([v[2] for v in items])
    compare = [
        ("delay_actual", "original_actual"),
        ("delay_shared", "original_shared"),
        *((k + "_actual", k + "_swapped") for k in MODELS),
        *((k + "_shared", "zero") for k in MODELS),
    ]
    out = summarize(people, err, compare)
    if "omitted" in out:
        return out
    out["pairs"] = out.pop("windows")
    for j, task in enumerate(TASKS):
        out[task]["directions"] = {
            k: {
                key: scores.person_mean(people, cond).mean()
                for key, cond in [
                    ("opposite", v[:, j] < 0),
                    ("same", v[:, j] > 0),
                    ("tie", v[:, j] == 0),
                ]
            }
            for k, v in orders.items()
        }
    return out


def check_old(summary, external):
    ref = json.loads((scores.TRANSFER if external else scores.INTERNAL).read_text())
    if ref["fit_sha256"] != lag.BASE or ref["counts"]["windows"] != summary["windows"]:
        raise ValueError("Reference scope")
    for tag, old in [
        ("original_F", "F"),
        ("original_T", "T"),
        ("original_H", "H"),
        ("original_lag15", "delayed"),
        ("hold", "hold"),
        ("ridge_F", "ridge_F"),
        ("ridge_H", "ridge_H"),
    ]:
        a = ref["methods"][old]["by_horizon"]
        b = np.stack([summary[k]["horizons"][tag] for k in TASKS], axis=1)
        if not np.allclose(a, b, atol=1e-5, rtol=0):
            raise ArithmeticError("Original scores changed for " + old)


def run(group, folder: Path, baseline: Path, *, external=False):
    w = group.w
    if external:
        if train.digest(baseline / "fit-7.json") != lag.BASE:
            raise ValueError("Different base")
        stamp = None
    else:
        stamp = train.verify_base(w, baseline)
    out = {}
    pair_rows = []
    count = np.zeros(len(w.people), dtype=int)
    for fold in (7,) if external else range(7):
        test = (
            np.ones(len(w.people), dtype=bool)
            if external
            else base.split(w.people, fold)[2]
        )
        count[test] += 1
        subset = group.subset(test)
        net, linear = model_files(folder, baseline, fold, stamp)
        x = base.assemble(subset.w)
        pred = predict(net, linear, x)
        # Use the released sensor reading unstandardized for this comparator.
        pred["hold"] = np.repeat(
            subset.w.readings[:, AT - 1 : AT].astype(float), len(END), axis=1
        )
        for k, err in errors(pred, subset.w.targets).items():
            if k not in out:
                out[k] = np.full(w.targets.shape, np.nan)
            out[k][test] = err
        pair = paired(subset, net, x, pred)
        if pair is not None:
            pair_rows.append(pair)
    if not (count == 1).all():
        raise ArithmeticError("Each origin must be held out once")
    compare = [
        ("delay_F", "original_F"),
        ("delay_F", "instant_F"),
        ("delay_F", "delay_off"),
        ("delay_H", "original_H"),
        ("delay_lag15", "delay_F"),
        *((k + "_F", k + "_" + policy) for policy in ("H", "T") for k in MODELS),
    ]
    results = {}
    for key, mask in group.selection().items():
        checks = compare.copy()
        if key == "meal":
            checks.extend((f"delay_{seed}", f"original_{seed}") for seed in base.SEEDS)
        results[key] = summarize(
            w.people[mask], {k: v[mask] for k, v in out.items()}, checks
        )
    check_old(results["all"], external)
    results["pairs"] = score_pairs(pair_rows)
    return results
