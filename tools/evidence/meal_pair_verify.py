"""Check paired training and transfer using different readers and solves.

Only workbook bytes, simulator outputs and saved aggregate results are
shared with the original workflow. No individual information is exported.
The Loughborough check is for noncommercial research (CC BY-NC 4.0).
"""

from __future__ import annotations

import argparse
import io
import json
from hashlib import sha256
from pathlib import Path

import numpy as np
import pandas as pd

if __package__:
    from . import meal_pair_transfer as transfer
else:
    import meal_pair_transfer as transfer

m = transfer.m
TARGETS = [30, 45, 60, 90, 120]
CHECKSUM = "4541cfc3791bb47a9eabbfa91604e6b6c4b0cb66b7700c89b9a0ebb5c07a0632"


def match(a, b):
    v, w = np.asarray(a), np.asarray(b)
    if v.shape != w.shape or not np.allclose(v, w, rtol=0, atol=2e-7):
        raise ValueError("Independent paired audit disagrees with release")


def design(latest, before, projection):
    a = np.asarray([latest, latest - before, *projection]) / 20
    return np.r_[1.0, np.clip(a, -4, 4)]


def exercise(x, y):
    """Augment with four pseudo-observations and solve each output by SVD."""
    mat = np.vstack([x, np.eye(5)[1:] * np.sqrt(0.05 * len(x))])
    return np.stack(
        [
            np.linalg.lstsq(mat, np.r_[channel / 20, np.zeros(4)], rcond=None)[0]
            for channel in y.T
        ],
        axis=-1,
    )


def verify_cross(cases, expected):
    by_person = {}
    joint = {}
    for person, truth, pred, bounds in cases:
        values = abs(np.subtract.outer(pred, truth))
        joint.setdefault(person, []).append((np.diag(values) <= bounds + 1e-8).all())
        by_person.setdefault(person, []).append(values)
    a = np.stack([np.mean(by_person[k], axis=0) for k in sorted(by_person)])
    summary = expected.get("cross", expected)
    if "cross" in expected:
        match(
            np.mean([np.mean(vals) for vals in joint.values()]),
            expected["both_covered"],
        )
    match([len(a), len(cases)], [summary["people"], summary["checks"]])
    match(a.mean(axis=0), summary["mae"])
    changes = a[:, 0] - a[:, 1]
    resamples = np.random.default_rng(33051).choice(
        len(a), size=(10000, len(a)), replace=True
    )
    for key, effect in zip(
        ("blood", "sensor", "interaction"),
        [changes[:, 0], changes[:, 1], changes[:, 0] - changes[:, 1]],
        strict=True,
    ):
        match(effect.mean(), summary[key]["difference"])
        match(
            np.quantile(effect[resamples].mean(axis=1), [0.025, 0.975]),
            summary[key]["interval"],
        )
        omitted = np.array([np.delete(effect, i).mean() for i in range(len(a))])
        match([omitted.min(), omitted.max()], summary[key]["delete_one"])


def verify_bath(directory, model, dev):
    src = m.source.archive(directory)
    meter = [12, 20, 24, 28, 36, 44]
    cgm = list(range(47, 72, 3))
    frame = pd.read_excel(
        io.BytesIO(src), header=None, skiprows=4, usecols=[1, 6, *meter, *cgm]
    ).dropna(how="all")
    if frame.shape != (105, 17):
        raise ValueError("Unmatched workbook geometry")
    menu = tuple(m.source.FOODS)
    subjects, conditions, m_values, s_values = [], [], [], []
    for idx, key, base, *measure in frame.itertuples(index=False, name=None):
        subjects.append(idx)
        conditions.append(menu.index(key))
        m_values.append([(v - base) * 18.0156 for v in measure[:5]])
        s_values.append([(v - measure[5]) * 18.0156 for v in measure[5:]])
    food, person = np.array(conditions), np.array(subjects)
    reference = m.reference()
    outputs = []
    for i, t in enumerate(TARGETS):
        last = t // 15 - 1
        x = np.stack(
            [
                design(z[last], z[last - 1], reference[item, i])
                for z, item in zip(s_values, food, strict=True)
            ]
        )
        y = np.array(
            [(b[i], s[last + 1]) for b, s in zip(m_values, s_values, strict=True)]
        )
        match(exercise(x, y), model["params"]["paired"][i])
        errors = []
        for j in range(len(x)):
            keep = (person != person[j]) & (food != food[j])
            if keep.sum() != 84:
                raise ValueError("Bad training set")
            dual = x[j] @ exercise(x[keep], y[keep]) * 20
            outputs.append((person[j], y[j], dual, model["half"][i]))
            errors.append(max(abs(dual - y[j])))
        match(sorted(errors)[94], model["half"][i])
    # Use source workbook participant order for the finite bootstrap.
    order = {v: i for i, v in enumerate(dict.fromkeys(subjects))}
    verify_cross([(order[key], *record) for key, *record in outputs], dev["results"])


def verify_transfer(directory, model, results):
    raw = (directory / "breakfast.xlsx").read_bytes()
    if sha256(raw).hexdigest() != transfer.source.WORKBOOK:
        raise ValueError("Breakfast digest")
    data = pd.read_excel(io.BytesIO(raw), sheet_name=None, usecols="A:C")
    if len(data) != 30:
        raise ValueError("Incorrect sheet count")
    ref = m.reference(breakfast=True)
    complete = {-15: {}, 0: {}}
    all_rows = []
    absolute = []
    for j, sheet in enumerate(data.values()):
        cols = (
            sheet.apply(pd.to_numeric, errors="coerce").groupby("time").median()
            * 18.0182
        )
        cols = cols.where((cols >= 20) & (cols <= 600))
        c, v = cols["CGM-reading"].dropna(), cols["BG"].dropna()
        pre = c.reindex([-30, -25, -20]).dropna()
        if -45 not in v or len(pre) < 2:
            continue
        for zero in (-15, 0):
            subset = []
            other = []
            for i, t in enumerate(TARGETS):
                target = zero + t
                if not (t == 30 or target - 30 in c):
                    continue
                if target - 15 not in c or target not in c or target not in v:
                    continue
                level = c[target - 15] - pre.median()
                prev = c[target - 30] - pre.median() if t > 30 else 0.0
                features = design(level, prev, ref[i])
                estimate = 20 * (features @ model["params"]["paired"][i])
                truth = [v[target] - v[-45], c[target] - pre.median()]
                subset.append((j, truth, estimate, model["half"][i]))
                if zero == -15 and zero in c:
                    hold = c[target - 15]
                    trend = hold + np.clip((hold - c[target - 30]) / 2, -60, 60)
                    other.append((j, [v[target], c[target]], [trend, hold], 0.0))
            if zero == -15:
                all_rows.extend(subset)
            if len(subset) == 5:
                complete[zero][j] = subset
                absolute.extend(other)
    verify_cross(all_rows, results["available"])
    verify_cross(absolute, results["absolute"])
    common = complete[-15].keys() & complete[0].keys()
    for zero, key in ((-15, "primary"), (0, "completion")):
        visits = complete[zero]
        verify_cross([a for v in visits.values() for a in v], results[key])
        verify_cross(
            [a for i in common for a in visits[i]],
            results["common_start" if zero == -15 else "common_completion"],
        )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("bath", type=Path)
    cli.add_argument("breakfast", type=Path)
    args = cli.parse_args()
    model, dev = transfer.frozen()
    raw = m.EXT.read_bytes()
    if sha256(raw).hexdigest() != CHECKSUM:
        raise ValueError("Transfer digest")
    verify_bath(args.bath, model, dev)
    print("Bath data, held-out predictions and fits verified")
    verify_transfer(args.breakfast, model, json.loads(raw))
    print("Verified all primary, matched, partial, timing and absolute comparisons")


if __name__ == "__main__":
    main()
