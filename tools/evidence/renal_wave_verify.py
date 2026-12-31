"""Scalar check on the MRI comparison. Shared inputs are the JPEG, tick
coordinates, exclusion and random draws. Reads neither extracted arrays
nor the trained Python model. Raises on any disagreeing primary result.
"""

from __future__ import annotations

import argparse
import bisect
import json
from itertools import combinations
from math import fsum, isclose
from pathlib import Path

import numpy as np

from .renal_wave_source import BOXES, EXCLUDED, pixels

HERE = Path(__file__).parent
T = tuple(range(50, 651, 10))


def close(a, b):
    if not isclose(a, b, abs_tol=1e-7, rel_tol=1e-9):
        raise AssertionError(f"{a} != {b}")


def avg(v):
    x = list(v)
    return fsum(x) / len(x)


def trace(image, box, red, times=T):
    x0, x1, y8, y0 = box
    evidence = {}
    values = []
    # Visit colors separately. No interpolation across color channels.
    # Row 8 right continues one quarter-scale above its 800 tick.
    top = y8 - 25 if box == BOXES[7][0] else y8
    for x in range(round(x0), round(x1) + 1):
        visible = []
        for y in range(round(top), round(y0) + 1):
            r, _, b = image[y, x]
            if (r - b if red else b - r) >= 55:
                visible.append(y)
        if visible:
            evidence[x] = 0.5 * (min(visible) + max(visible))
    columns = sorted(evidence)
    for ms in times:
        pos = x0 + ms * 0.001 * (x1 - x0)
        idx = bisect.bisect_right(columns, pos)
        lo = columns[max(0, idx - 1)]
        hi = columns[min(len(columns) - 1, idx)]
        off = 0 if hi == lo else (pos - lo) / (hi - lo)
        mid = (1 - off) * evidence[lo] + off * evidence[hi]
        values.append((y0 - mid) * 800 / (y0 - y8))
    return values


def read(jpeg):
    a = pixels(jpeg)
    return {
        (i, s, r): trace(a, box, r)
        for i, row in enumerate(BOXES)
        for s, box in enumerate(row)
        for r in [0, 1]
        if not r or (i, s) != EXCLUDED
    }


def data(curves, kind):
    ans = {}
    for (p, s, r), wave in curves.items():
        key = (p, s if kind == "same" else 1 - s, int(kind == "red"))
        if not r or key not in curves:
            continue
        ans.setdefault(p, {})[s] = list(zip(curves[key], wave, strict=True))
    return ans


def learn(samples):
    inputs = {}
    outputs = {}
    for s in range(2):
        training = [d[s] for d in samples.values() if s in d]
        inputs[s] = [avg(v[0] for v in phase) for phase in zip(*training, strict=True)]
        outputs[s] = [avg(v[1] for v in phase) for phase in zip(*training, strict=True)]
    xy = []
    xx = []
    for side in samples.values():
        for s, pairs in side.items():
            for j, (x, y) in enumerate(pairs):
                a = x - inputs[s][j]
                b = y - outputs[s][j]
                xy.append(a * b / len(side))
                xx.append(a * a / len(side))
    beta = max(0, min(1, fsum(xy) / fsum(xx)))
    return beta, inputs, outputs


def score(d, omit=()):
    data = {k: v for k, v in d.items() if k not in omit}
    mean = []
    adjusted = []
    for i, person in data.items():
        beta, x, y = learn({k: v for k, v in data.items() if k != i})
        errors = []
        for s, items in person.items():
            for j, (u, v) in enumerate(items):
                mean_hat = y[s][j]
                hat = mean_hat + beta * (u - x[s][j])
                errors.append((abs(mean_hat - v), abs(hat - v)))
        mean.append(avg(e[0] for e in errors))
        adjusted.append(avg(e[1] for e in errors))
    return mean, adjusted


def swap(data):
    outcomes = []
    for i, j in combinations(data, 2):
        beta, x, y = learn({k: v for k, v in data.items() if k not in (i, j)})
        matching = []
        wrong = []
        for p, q in [(i, j), (j, i)]:
            for s in set(data[p]).intersection(data[q]):
                for m, (u, v) in enumerate(data[p][s]):
                    intercept = y[s][m] - beta * x[s][m]
                    matching.append(abs(v - intercept - beta * u))
                    wrong.append(abs(v - intercept - beta * data[q][s][m][0]))
        outcomes.append(avg(matching) - avg(wrong))
    return outcomes


def verify(path):
    ref = json.loads((HERE / "renal_wave_results.json").read_bytes())
    fit = json.loads((HERE / "renal_wave_fit.json").read_bytes())
    curves = read(path)
    close(len(curves), 39)
    for k in ["cross", "same", "red"]:
        scores = ref[k]["comparison"]
        d = data(curves, k)
        a, b = score(d)
        close(avg(a), scores["mean"])
        close(avg(b), scores["shrink"])
        diff = [y - x for x, y in zip(a, b, strict=True)]
        close(sum(i < 0 for i in diff), scores["better"])
        close(avg(diff), scores["difference"])
        if k != "cross":
            continue
        beta, x, y = learn(d)
        close(fit["weight"], beta)
        for l, v in [("sourceMean", x), ("targetMean", y)]:
            for side in [0, 1]:
                for p, q in zip(fit[l][side], v[side], strict=True):
                    close(p, q)
        # Use the NumPy generator only to match the sampled indices.
        draws = np.random.default_rng(4316806).integers(0, len(d), size=(10000, len(d)))
        boots = sorted(avg(diff[j] for j in row) for row in draws)
        for p, r in zip((0.025, 0.975), scores["interval"], strict=True):
            target = p * (len(boots) - 1)
            i = int(target)
            close((i + 1 - target) * boots[i] + (target - i) * boots[i + 1], r)
        shift = swap(d)
        close(avg(shift), ref["swap"]["difference"])
        close(sum(x < 0 for x in shift), ref["swap"]["better"])
        lo = []
        for p in d:
            m, n = score(d, (p,))
            lo.append(avg(n) - avg(m))
        close(min(lo), ref["refit"]["span"][0])
        close(max(lo), ref["refit"]["span"][1])
    print(
        "Independent column extraction, all three pairings, means, coefficient, bootstrap, refits and assignments match."
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("jpeg", type=Path)
    verify(p.parse_args().jpeg)
