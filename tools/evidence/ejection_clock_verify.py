"""Recompute the timing study directly from labels with scalar matching.

No import of the modeling, pairing, reduction or fitting functions. Use
augmented least squares, including an explicit unpenalized first column.
"""

from __future__ import annotations

import argparse
import csv
import json
from math import isclose
from pathlib import Path
from statistics import mean, median
from zipfile import ZipFile

import numpy as np

ROOT = Path(__file__).parent


def check(x, y):
    if not isclose(x, y, rel_tol=1e-8, abs_tol=1e-7):
        raise AssertionError(f"{x} != {y}")


def series(data):
    rows = {}
    for r in csv.DictReader(data.decode().splitlines()):
        d = rows.setdefault(r["heartbeat_id"], {})
        d.setdefault(r["label"], []).append(int(r["sample_absolute"]))
    return sorted(rows.values(), key=lambda d: d["start"])


def read(path, unit):
    from collections import defaultdict

    visits = defaultdict(dict)
    with ZipFile(path) as z:
        for n in z.namelist():
            f = n.split("/")[-1]
            if not (f.startswith("reference_labels_") and f.endswith("_ecg.csv")):
                continue
            r = n.split("/")[-2]
            if r not in ("rater_01", "rater_02"):
                continue
            tokens = (
                f.removeprefix("reference_labels_").removesuffix("_ecg.csv").split("_")
            )
            if unit == 1:
                person, day, task = tokens[1], tokens[2], "_".join(tokens[3:])
            else:
                person, day, task = tokens[0], "tilt", tokens[-1]
            ecg = series(z.read(n))
            icg = series(z.read(n[:-7] + "icg.csv"))
            a = [v["start"][0] for v in ecg]
            b = [v["start"][0] for v in icg]
            hr = 60000 / (unit * median(u["end"][0] - u["start"][0] for u in ecg))
            rb = []
            qb = []
            prev = a[0] + 0.35 * (ecg[0]["end"][0] - a[0])
            for i, start in enumerate(a):
                if i:
                    prev = (20 * start - 7 * prev) / 13
                j = min(range(len(b)), key=lambda k: abs(b[k] - start))
                if abs(start - b[j]) * unit > 100 or i != min(
                    range(len(a)), key=lambda k: abs(a[k] - b[j])
                ):
                    continue
                q, g = ecg[i], icg[j]
                if any(t in v for v in (q, g) for t in ("", "Artefact")):
                    continue
                if (
                    len(q.get("Q-wave_onset", [])) != 1
                    or len(g.get("B-point", [])) != 1
                ):
                    continue
                y, x = g["B-point"][0], q["Q-wave_onset"][0]
                if start <= x < q["end"][0] and b[j] <= y < g["end"][0] and x < y:
                    qb.append((y - x) * unit)
                    if i >= 5:
                        rb.append((y - prev) * unit)
            visits[person, day, task][r] = (
                hr,
                median(qb) if len(qb) >= 5 else None,
                median(rb) if len(rb) >= 3 else None,
            )
    return visits


def pairs(visits, j):
    out = {}
    for key, labels in visits.items():
        if len(labels) == 2 and all(v[j] is not None for v in labels.values()):
            out[key] = (
                mean(v[0] for v in labels.values()),
                mean(v[j] for v in labels.values()),
            )
    return out


def rows(x):
    keys = sorted({k[0] for k in x})
    out = {}
    for p in keys:
        block = []
        for v, visit in enumerate(("ftsst", "tsst")):
            prior = x.get((p, visit, "pause_1"))
            for t, task in enumerate(("talk", "math")):
                later = x.get((p, visit, task))
                if prior and later:
                    block.append([v, t, prior[0], later[0], prior[1], later[1]])
        if len(block) == 4:
            out[p] = np.asarray(block, float)
    return out


def solve(train, k):
    x = train[:, :k]
    sd = x.std(axis=0)
    sd[sd == 0] = 1
    a = np.column_stack([np.ones(len(x)), (x - x.mean(0)) / sd])
    extra = np.column_stack((np.zeros(k), np.diag(np.full(k, np.sqrt(0.1 * len(a))))))
    beta = np.linalg.lstsq(
        np.vstack([a, extra]), np.r_[train[:, -1], np.zeros(k)], rcond=None
    )[0]
    return np.r_[beta[0] - x.mean(0) @ (beta[1:] / sd), beta[1:] / sd]


def verify(emp, g):
    ref = json.loads((ROOT / "ejection_clock_results.json").read_bytes())
    fit = json.loads((ROOT / "ejection_clock_fit.json").read_bytes())
    for j, k in enumerate(("qb", "rb"), start=1):
        expected = ref["clocks"][k]["pooled"]
        blocks = rows(pairs(emp, j))
        a = np.vstack(list(blocks.values()))
        n = expected["empkins"]["n"]
        check(len(blocks), n)
        slopes = fit["clocks"][k]["models"]
        for name, d in (("known", 4), ("early", 5)):
            params = slopes[name]
            for key, value in zip(
                ["constant", "stress", "math", "earlyRate", "currentRate", "earlyMs"][
                    : d + 1
                ],
                solve(a, d),
                strict=True,
            ):
                check(params[key], value)
        errors = {"known": [], "early": [], "carry": []}
        for held, block in blocks.items():
            train = np.vstack([v for u, v in blocks.items() if u != held])
            for name, d in (("known", 4), ("early", 5)):
                beta = solve(train, d)
                pred = beta[0] + block[:, :d] @ beta[1:]
                errors[name].append(abs(pred - block[:, 5]).mean())
            errors["carry"].append(abs(block[:, 4] - block[:, 5]).mean())
        for name, v in errors.items():
            check(mean(v), expected["empkins"]["scores"][name]["mae"])
            if name == "early":
                continue
            z = expected["empkins"]["versus"][name]
            delta = np.subtract(errors["early"], v)
            check(int(np.sum(delta < 0)), z["better"])
            draws = np.random.default_rng(70176).choice(delta, (10000, n), replace=True)
            for q, p in zip(z["ci"], [0.025, 0.975], strict=True):
                check(q, np.quantile(draws.mean(1), p))
        x = a[:, 3] - a[:, 2]
        y = a[:, 5] - a[:, 4]
        m = (x @ y) / (x @ x)
        check(m, slopes["change"]["diffRate"])
        table = pairs(g, j)
        for task in ("pause", "tiltup", "tiltlevel"):
            v = [y[1] for k0, y in table.items() if k0[-1] == task]
            check(median(v), ref["windows"]["guardian"]["tilt"][task][k]["median"])
            if task == "pause":
                continue
            carry = []
            fitted = []
            for (p, day, t), (rate, target) in table.items():
                if t != task or (p, day, "pause") not in table:
                    continue
                h, t0 = table[p, day, "pause"]
                fitted.append(abs(t0 + m * (rate - h) - target))
                carry.append(abs(t0 - target))
            ext = expected["guardian"][task]
            check(len(carry), ext["n"])
            check(mean(carry), ext["carry"])
            check(mean(fitted), ext["transferred"])
            check(np.sum(np.less(fitted, carry)), ext["difference"]["better"])
        print(k, n, "paired visits, both datasets checked against separate extraction")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("empkins", type=Path)
    ap.add_argument("guardian", type=Path)
    args = ap.parse_args()
    verify(read(args.empkins, 1), read(args.guardian, 2))
