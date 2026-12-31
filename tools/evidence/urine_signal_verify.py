"""Independent checks of the paired HuMet signal experiment.

Build panels by day and hour from the source columns, reconstruct ratios
in linear space, solve augmented least squares by SVD and the Gaussian
system by eigenvectors. No imports from the model or scoring modules.
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_data as h
else:
    import humet_data as h

HERE = Path(__file__).resolve().parent
GROUPS = ((3, 8), (3, 12), (4, 8))
BLOOD = ("01050036", "01050035")
SPOT = ("02090801", "02090743")
ONE = ("g0", "g1")
TWO = ONE + ("i0", "i1")
SPEC = {
    "start": ("g0",),
    "glucose": ONE,
    "blood": TWO,
    "kernel": ONE,
    "hour2": TWO + ("g2", "i2"),
    "concurrent": ONE + ("g2", "g3", "g4"),
    "spot": ("before",),
    "both": ("before", *ONE),
    "panel": ("before", *TWO),
    "earlier": ("previous", *ONE),
    "endGlucose": ONE,
}


def eq(a, b, tol=1e-9):
    if np.shape(a) != np.shape(b) or not np.allclose(a, b, rtol=0, atol=tol):
        raise ValueError("Independent numerical check failed")


def arrays(folder):
    s = h.read_file(folder, "sample")
    d = h.read_file(folder, "df_none_raw").set_index(["subject", "timepoint"])
    if not d.index.is_unique:
        raise ValueError("Duplicate subject and timepoint")

    def panel(day, hour, columns):
        at = s[(s.day == day) & (s.timepoint_time == hour) & s.Plasma]
        if len(at) != 1 or (columns == SPOT and not at.Urine.item()):
            raise ValueError("Invalid clock")
        key = f"{int(at.timepoint.item()):02d}"
        frame = d.xs(key, level=1).sort_index()
        if list(frame.index) != [f"{i:02d}" for i in range(1, 16)]:
            raise ValueError("Expected complete subjects")
        return frame.loc[:, list(columns)].to_numpy(dtype=float)

    drinks = []
    for day, start in GROUPS:
        drinks.append(np.stack([panel(day, start + h, BLOOD) for h in range(5)]))
    u = np.stack(
        [
            np.stack([panel(day, start + i, SPOT) for i in (0, 4)])
            for day, start in GROUPS
        ]
    )
    history = np.stack([panel(1, t, SPOT) for t in (8, 12, 16, 20, 24)])
    past = panel(2, 8, SPOT)
    return np.stack(drinks), u, history, past


def inputs(arrays, name):
    blood, urine, fast, past = arrays

    def signal(a):
        if name == "ratio":
            return a[..., 0] / a[..., 1]
        return a[..., int(name == "creatinine")]

    z = signal(urine)
    ref = np.prod(signal(fast), axis=0) ** 0.2
    y = np.log2(z[:, 1] / z[:, 0]).T
    endpoint = np.log2(z[:, 1] / ref).T
    out = {
        "before": np.log2(z[:, 0] / ref).T,
        "previous": np.tile(np.log2(signal(past) / ref)[:, None], 3),
    }
    for t in range(5):
        g = blood[:, t, :, 0].T
        x = blood[:, t, :, 1].T + 1
        out[f"g{t}"] = g - blood[:, 0, :, 0].T if t else g
        out[f"i{t}"] = np.log2(x / (blood[:, 0, :, 1].T + 1)) if t else np.log2(x)
    return out, y, endpoint


def predict(k, train, query, data, check=None, override=None):
    features, y, end = data
    if k == "carry":
        return np.zeros_like(y[query])
    if k == "mean":
        return np.tile(np.mean(y[train], 0), (len(query), 1))
    if k == "median":
        return np.tile(np.median(y[train], 0), (len(query), 1))
    if k == "revert":
        return -features["before"][query]
    if k == "endMean":
        return np.tile(np.mean(end[train], 0), (len(query), 1))
    raw = np.stack([features[j] for j in SPEC[k]], axis=2)
    x = raw[train]
    test = raw[query].copy()
    if override is not None:
        test[:, :, 0] = features["before"][override]
    goal = (end if k == "endGlucose" else y)[train]
    dev = x.mean(axis=0)
    sd = x.var(axis=0).mean(axis=0) ** 0.5
    sd[sd == 0] = 1.0
    dim = len(SPEC[k])
    a = ((x - dev) / sd).reshape(-1, dim)
    q = (test - dev) / sd
    m = goal.mean(axis=0)
    target = (goal - m).ravel()
    if k == "kernel":

        def gram(b):
            left = np.einsum("ij,ij->i", b, b)
            right = np.einsum("ij,ij->i", a, a)
            return np.exp(0.5 * (b @ a.T) - 0.25 * (left[:, None] + right))

        w, v = np.linalg.eigh(gram(a))
        alpha = v @ ((v.T @ target) / (w + 0.05 * len(a)))
        return m + (gram(q.reshape(-1, dim)) @ alpha).reshape(len(q), 3)
    aug = np.vstack([a, np.eye(dim) * np.sqrt(len(a)) / 2])
    b = np.linalg.lstsq(aug, np.r_[target, np.zeros(dim)], rcond=None)[0]
    if check is not None:
        for val, key in zip(
            (m, sd, dev, b), ("mean", "scale", "center", "slope"), strict=True
        ):
            eq(val, check[key])
    return m + np.einsum("nkp,p->nk", q, b)


def predictions(data, people, key):
    return np.concatenate(
        [predict(key, [j for j in people if j != i], [i], data) for i in people]
    )


def compare(losses, row):
    values = np.asarray(losses)
    eq(len(values), row["people"])
    eq((values < 0).sum(), row["improved"])
    eq(values.mean(), row["delta"])
    draws = np.random.Generator(np.random.PCG64(73101)).choice(
        values, size=(10000, len(values))
    )
    eq(np.percentile(draws.mean(axis=1), [2.5, 97.5]), [row["low"], row["high"]])


def validate(data, metrics):
    _, y, end = data
    people = list(range(len(y)))

    def score(row, p, gold):
        err = p - gold
        eq(np.abs(err).mean(), row["mae"])
        eq(np.abs(err).mean(0), row["maeByEpisode"])
        eq(np.sqrt((err**2).mean()), row["rmse"])
        eq(err.mean(), row["bias"])
        eq(np.median(p, axis=0), row["medianPrediction"])
        eq((np.sign(p) == np.sign(gold)).sum(), row["signMatches"])
        eq(np.count_nonzero(p > 0), row["predictedUp"])
        for direction, cond in (("Up", gold > 0), ("Down", gold < 0)):
            eq(np.count_nonzero(cond), row["actual" + direction])
            eq(np.count_nonzero(p[cond] * gold[cond] > 0), row["correct" + direction])
        eq((np.sign(p) == np.sign(gold)).sum(0), row["signByEpisode"])
        return np.abs(err).mean(axis=1)

    errors = {}
    for k, row in metrics["change"].items():
        errors[k] = score(row, predictions(data, people, k), y)
    for k, row in metrics["vsMean"].items():
        compare(errors[k] - errors["mean"], row)
    for label, row in metrics["differences"].items():
        a, b = label.split("-")
        compare(errors[a] - errors[b], row)
    losses = {}
    for k, row in metrics["endpoint"].items():
        p = predictions(data, people, k)
        if not k.startswith("end"):
            p += data[0]["before"]
        losses[k] = score(row, p, end)
    for k, row in metrics["vsEndMean"].items():
        compare(losses[k] - losses["endMean"], row)
    ob = metrics["observed"]
    eq(np.quantile(y, [0.25, 0.5, 0.75], axis=0), ob["quartiles"])
    eq((y > 0).sum(0), ob["rise"])
    eq(y.mean(0), ob["mean"])
    eq(end.mean(0), ob["endMean"])
    eq(np.quantile(end - y, [0.25, 0.5, 0.75], axis=0), ob["beforeQuartiles"])


def swaps(data, report):
    gold = data[1]
    ids = range(len(gold))
    errors = np.zeros((len(gold), 5))
    for i, j in itertools.permutations(ids, 2):
        train = [k for k in ids if k != i and k != j]
        p = np.concatenate(
            [
                predict("glucose", train, [i, j], data),
                predict("both", train, [i, j], data),
                predict("both", train, [j], data, override=[i]),
            ]
        )
        errors[i] += np.mean(np.abs(gold[i] - p), axis=1) / (len(gold) - 1)
    for k, v in zip(
        ["own", "other", "bothOwn", "bothOther", "otherBlood"], errors.T, strict=True
    ):
        eq(v.mean(), report["loss"][k])
    compare(errors[:, 0] - errors[:, 1], report["glucose"])
    compare(errors[:, 2] - errors[:, 3], report["both"])
    compare(errors[:, 2] - errors[:, 4], report["bloodOnlySwap"])


def check(folder):
    result = json.loads((HERE / "urine_signal_results.json").read_bytes())
    raw = (HERE / "urine_signal_fit.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != result["digest"]:
        raise ValueError("Wrong calibration file")
    fit = json.loads(raw)
    a = arrays(folder)
    eq(np.quantile(a[0], [0.25, 0.5, 0.75], axis=2), fit["plasmaQuartiles"])
    centered = []
    for k in ("glucose", "ratio", "creatinine"):
        data = inputs(a, k)
        y = data[1]
        validate(data, result["results"][k])
        centered.append((y - y.mean(0)).ravel())
    eq(np.corrcoef(centered), result["correlation"])
    data = inputs(a, "glucose")
    swaps(data, result["assignment"])
    all_rows = list(range(15))
    for k, row in fit["models"].items():
        predict(k, all_rows, all_rows, data, check=row)
    for k, stats in result["omitOne"].items():
        differences = []
        for i in all_rows:
            people = [p for p in all_rows if p != i]

            def loss(key, ids=people):
                return np.mean(np.abs(predictions(data, ids, key) - data[1][ids]))

            differences.append(loss(k) - loss("mean"))
        eq(
            [min(differences), max(differences), sum(x < 0 for x in differences)],
            [stats["min"], stats["max"], stats["below"]],
        )
    print(
        "Verified 240 paired assay signals, 45 forecasts per model, all scores, swaps, refits and coefficients."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    check(parser.parse_args().folder)
