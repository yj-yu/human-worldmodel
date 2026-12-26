"""Check shift estimates with augmented least squares and direct reference lists."""

from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import blood_shift as study
else:
    import blood_shift as study


def fit(train):
    def inputs(rows):
        glucose = np.log(rows[:, :2, 0])
        ratio = np.log(rows[:, 1, 1] / rows[:, 0, 1])
        return np.column_stack([glucose, ratio])

    x = inputs(train)
    y = np.log(train[:, 2:, 0])
    centers = x.mean(axis=0)
    scales = x.std(axis=0)
    z = (x - centers) / scales
    predictions = []
    for n in (2, 3):
        a = np.vstack([z[:, :n], np.eye(n) * np.sqrt(len(x) * 0.1)])
        rhs = np.vstack([y - y.mean(axis=0), np.zeros((n, 3))])
        w = np.linalg.lstsq(a, rhs, rcond=None)[0]
        predictions.append(w / scales[:n, None])
    own, joint = predictions

    def predict(rows):
        q = inputs(rows) - centers
        base = y.mean(axis=0) + q[:, :2] @ own
        extra = y.mean(axis=0) + q @ joint
        return (
            base,
            extra,
            {"conditional": extra - base, "ratio_only": q[:, -1:] * joint[-1]},
        )

    return predict


def finite(e, z):
    """Covariance of distinct draws is minus the sample covariance over N."""
    n = len(e)
    v = e.var(axis=0, ddof=1)
    u = z.var(axis=0, ddof=1)
    cross = ((e - e.mean(axis=0)) * (z - z.mean(axis=0))).sum(axis=0) / (n - 1)
    bias = (e - z).mean(axis=0)
    return np.array(
        [
            bias**2 + (1 - 1 / n) * v + (1 / k - 1 / n) * u + 2 * cross / n
            for k in range(1, n)
        ]
    )


def direct(e, z):
    """Enumerate every subset size and eligible query. Bath visits only."""
    n = len(z)
    pools = [tuple(j for j in range(n) if j != i) for i in range(n)]
    result = []
    count = 0
    for k in range(1, n):
        idx = np.array([list(itertools.combinations(rest, k)) for rest in pools])
        held = e[:, None, :] - z[idx].mean(axis=2)
        result.append(np.square(held).mean(axis=(0, 1)))
        count += idx.shape[0] * idx.shape[1]
    return np.array(result), count


def verify(folder, site):
    studies, paired = study.load(folder, site)
    result = json.loads(study.OUTPUT.read_text(encoding="utf-8"))
    gaps = []
    count = 0

    def match(x, y):
        np.testing.assert_allclose(x, y, rtol=1e-10, atol=1e-12)
        gaps.append(float(np.max(np.abs(np.subtract(x, y)))))

    def check(predict, target, table):
        nonlocal count
        base, extra, offsets = predict(target[:, :2])
        truth = np.log(target[:, 2:, 0])
        e = extra - truth
        err = (base - truth) ** 2
        entries = table["methods"]
        match(np.mean(err, axis=0), entries["own"]["mse"])
        match((e**2).mean(axis=0), entries["joint"]["mse"])
        for key, z in offsets.items():
            risks = finite(e, z)
            match(risks[7], entries[key]["mse"])
            match(risks.mean(axis=1), entries[key]["by_k"])
            if len(target) <= 10:
                literal, subsets = direct(e, z)
                count += subsets
                match(literal, risks)
        match(
            finite(e, offsets["conditional"])[7].mean() - err.mean(), table["contrast"]
        )

    for train, source in studies.items():
        predict = fit(source)
        test = "sugar" if train == "norway" else "norway"
        check(predict, studies[test], result["routes"][train + "_to_" + test])
        for s, letter in enumerate(("v", "a")):
            path = train + "_to_bath_" + letter
            check(predict, paired[:, 0, s], result["routes"][path])
            for t, visit in enumerate(("rest", "exercise")):
                rows = np.delete(paired[:, t, s], 1, axis=0)
                check(predict, rows, result["paired"][path][visit])

    source, target = studies["sugar"], studies["norway"]

    def primary(train, test):
        base, extra, terms = fit(train)(test[:, :2])
        truth = np.log(test[:, 2:, 0])
        return finite(extra - truth, terms["conditional"])[7].mean() - np.mean(
            (base - truth) ** 2
        )

    delta = primary(source, target)
    pair = result["primary"]
    match(delta, pair["delta"])
    se2 = 0.0
    for i, panel in enumerate((source, target)):
        values = []
        for j in range(len(panel)):
            arrays = [source, target]
            arrays[i] = np.delete(panel, j, axis=0)
            values.append(primary(*arrays))
        m = len(panel)
        pseudo = delta * m - (m - 1) * np.array(values)
        se2 += pseudo.var(ddof=1) / m
    match(np.sqrt(se2), pair["se"])
    return {
        "sets_per_rule": count // 2,
        "jackknife_deletions": len(source) + len(target),
        "max_abs_difference": max(gaps),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("bath", type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.folder, args.bath), indent=2))
