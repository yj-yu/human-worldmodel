"""Recompute the EMG and acceleration comparisons without the main learner.

Use the independent breath recount, direct sensor indexing, ratios of
scalar means and an augmented least-squares design. The synchronized
cache and causal filter are common inputs to both implementations.
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_verify as v
else:
    import effort_verify as v


def scalar_change(low, high):
    if not (np.isfinite([low, high]).all() and low > 0 and high > 0):
        return None
    return min(3, max(-3, math.log2(high / low)))


def legs(samples, t0, old, new, start, cut, end):
    def means(left, right, code):
        a = t0 + left
        b = t0 + right
        mask = (a <= samples[0]) & (samples[0] < b) & (samples[1] == code)
        out = []
        for values in samples[2:, mask]:
            kept = [x for x in values.tolist() if x >= 0 and math.isfinite(x)]
            out.append(
                math.fsum(kept) / len(kept)
                if len(kept) >= 47.5 * (right - left) and max(kept) > min(kept)
                else math.nan
            )
        return out

    x = means(start, cut, old)
    y = means(cut, end, new)
    changes = [scalar_change(*pair) for pair in zip(x, y, strict=True)]
    ratio = []
    for i in range(8):
        two = [a for a in changes[i::8] if a is not None]
        ratio.append(sum(two) / len(two) if two else 0)
    return ratio


def accelerometers(raw, t, before, after):
    def signal(start, end, code, offset):
        idx = (raw[1] == code) & (raw[0] >= start) & (raw[0] < end)
        x = raw[offset : offset + 3, idx].T
        x = x[np.isfinite(x).all(axis=1)]
        if len(x) < 128 * 0.95 * (end - start) or not np.any(x != x[0]):
            return math.nan
        return math.sqrt(np.sum(np.var(x, axis=0)))

    out = []
    for j in (2, 5, 8, 11):
        value = scalar_change(signal(t - 60, t, before, j), signal(t, t + 15, after, j))
        out.append(value or 0)
    return out


def recount(folder):
    clocks = []
    source, rows = v.recount(folder, origins=clocks)
    signals = []
    prior = None
    for (person, key, t), row in zip(clocks, rows, strict=True):
        if prior != (person, key):
            with v.raw.open_cache(folder, person) as archive:
                emg = archive[key + "_envelope"]
                acc = archive[key + "_motion"]
            prior = person, key
        old, new = row[2:4]
        muscle = legs(emg, t, old, new, -60, 0, 15)
        motion = accelerometers(acc, t, old, new)
        signals.append(
            {
                "ridge": [],
                "emg": muscle,
                "motion": motion,
                "fusion": muscle + motion,
                "shared": [sum(muscle) / 8],
                "placebo": legs(emg, t, old, old, -60, -15, 0),
                "emg5": legs(emg, t, old, new, -60, 0, 5),
                "emg30": legs(emg, t, old, new, -60, 0, 30),
            }
        )
    return source, rows, signals


def setup(source, rows, signals, held=None, omit=None):
    table, cases, _ = v.prepare(source, rows, held, omit)
    keep = [
        sensor
        for row, sensor in zip(rows, signals, strict=True)
        if (
            (row[0] == held and (omit is None or row[1] == omit))
            or (row[0] != held and not row[4] and row[1] != omit)
        )
    ]
    for rec, sensor in zip(cases, keep, strict=True):
        rec["sensors"] = sensor
    return table, cases


def design(case, key):
    hidden = key.startswith("blind")
    baseline = case["u"] if hidden else case["prior"][2:]
    z = case["fields"]["masked" if hidden else "ridge"]
    add = case["sensors"][key[5:].lower() if hidden else key]
    return np.r_[z, add], baseline


def solve(cases, rules):
    train = [c for c in cases if c["train"]]
    n = Counter(c["p"] for c in train)
    factor = np.sqrt([len(train) / (n[r["p"]] * len(n)) for r in train])
    out = {}
    for key in rules:
        if key == "lag":
            continue
        x, err = [], []
        for row in train:
            terms, center = design(row, key)
            x.append(terms)
            err.append(((row["y"][2:] - center) / v.S).ravel())
        dim = len(x[0])
        a = np.vstack([np.array(x) * factor[:, None], math.sqrt(8) * np.eye(dim)[1:]])
        b = np.vstack([np.array(err) * factor[:, None], np.zeros((dim - 1, 10))])
        out[key] = np.linalg.lstsq(a, b, rcond=None)[0]
    return out


def apply(row, weights):
    pred = {"lag": row["prior"][2:]}
    for key, w in weights.items():
        x, base = design(row, key)
        pred[key] = base + (x @ w).reshape(2, 5) * v.S
    return (
        row["p"],
        row["task"],
        {k: np.maximum(y, 1) for k, y in pred.items()},
        row["y"][2:],
    )


def check(folder):
    scores = json.loads((v.HERE / "early_results.json").read_text())
    model = json.loads((v.HERE / "early_fit.json").read_text())
    data = recount(folder)
    table, sample = setup(*data)
    coef = solve(sample, model["weights"])
    for k, value in coef.items():
        np.testing.assert_allclose(value, model["weights"][k], rtol=0, atol=1e-12)
    for k, row in table.items():
        v.same(row, model["actions"][str(k)])
    buckets = {k: [] for k in ("switch", "steady", "transfer")}
    for person in range(1, 11):
        _, here = setup(*data, person)
        weights = solve(here, scores["switch"]["methods"])
        for row in here:
            if not row["train"]:
                buckets["steady" if row["control"] else "switch"].append(
                    apply(row, weights)
                )
        for task in scores["transfer"]["byTask"]:
            _, here = setup(*data, person, task)
            weights = solve(here, scores["transfer"]["methods"])
            for row in here:
                if not row["train"] and not row["control"]:
                    buckets["transfer"].append(apply(row, weights))
    for k, items in buckets.items():
        section = scores[k]
        v.score(items, section)
        for pair, values in section["extra"].items():
            key, other = pair.split("Minus")
            base = other[0].lower() + other[1:]
            a = dict(section["methods"][key], paired=values)
            v.score(
                items,
                {
                    "baseline": base,
                    "n": section["n"],
                    "people": section["people"],
                    "methods": {key: a, base: section["methods"][base]},
                },
            )
    print(
        "Verified",
        len(coef),
        "fitted rules, three evaluations and every paired interval.",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    check(parser.parse_args().cache)
