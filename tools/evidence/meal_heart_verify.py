"""Independent pandas and least-squares replay, reading only breakfast time and HR.

No calls to the training or screening implementations. Checks both baseline
lengths, pooled exports, paired intervals and the follow-up history controls.
"""

from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from hashlib import file_digest
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd

ROOT = Path(__file__).parent
RECIPES = {
    268: (24, 22, 10.5),
    448: (66, 22, 10.5),
    608: (66, 66, 10.5),
    712: (66, 22, 42),
}
FIELDS = (
    "Timestamp",
    "HR",
    "Meal Type",
    "Calories",
    "Amount Consumed",
    "Carbs",
    "Protein",
    "Fat",
    "Fiber",
)


def check(a, b):
    np.testing.assert_allclose(a, b, rtol=0, atol=1.1e-8)


def load_tables(path):
    with path.open("rb") as f:
        if (
            file_digest(f, "sha256").hexdigest()
            != "05c8b0e6f1a2757050aced55ce4bf6ab2ac9b30f2fd8ca193056812d9c621d4d"
        ):
            raise ValueError("Unexpected version")
    with ZipFile(path) as z:
        names = sorted(
            k
            for k in z.namelist()
            if re.fullmatch(r"CGMacros/CGMacros-[0-9]+/CGMacros-[0-9]+\.csv", k)
        )
        check(len(names), 45)
        for k, key in enumerate(names):
            with z.open(key) as f:
                table = pd.read_csv(f, usecols=lambda c: c.strip() in FIELDS)
            table.columns = table.columns.str.strip()
            if "Amount Consumed" not in table:
                continue
            table.index = pd.to_datetime(table.pop("Timestamp"), format="mixed")
            hr = table.loc[table.HR.between(30, 220), "HR"].groupby(level=0).median()
            labels = table["Meal Type"].str.strip().str.lower().fillna("")
            meals = labels[labels != ""].sort_index()
            for t, r in (
                table[(labels == "breakfast") & (table["Amount Consumed"] == 100)]
                .sort_index()
                .iterrows()
            ):
                kcal = r.Calories
                if (
                    kcal not in RECIPES
                    or r.Fiber != 0
                    or (r.Carbs, r.Protein, r.Fat) != RECIPES[kcal]
                ):
                    continue
                t0 = t - pd.Timedelta(minutes=180)
                t1 = t + pd.Timedelta(minutes=120)
                if len(meals.loc[t0:t1]) != 1:
                    continue
                a = hr.reindex(
                    pd.date_range(t - pd.Timedelta(minutes=30), periods=150, freq="min")
                ).to_numpy()

                def med(x):
                    good = x[np.isfinite(x)]
                    return np.median(good) if len(good) * 3 >= len(x) * 2 else np.nan

                targets = np.array([med(a[j - 10 : j]) for j in (60, 90, 120, 150)])
                if np.isfinite(targets).all():
                    yield (k, t, int(kcal), med(a[15:30]), med(a[:30]), targets)


def series(rows, long):
    t = []
    for person, stamp, kcal, b, c, targets in rows:
        baseline = c if long else b
        if not np.isfinite(baseline):
            continue
        angle = 2 * np.pi * (stamp.hour * 60 + stamp.minute) / 1440
        x = [baseline, np.sin(angle), np.cos(angle), kcal, *RECIPES[kcal]]
        t.append((person, stamp, x, targets - baseline))
    return (
        np.array([a[0] for a in t]),
        np.array([a[1] for a in t]),
        np.array([a[2] for a in t]),
        np.array([a[3] for a in t]),
    )


def group(ids, values):
    return np.array([values[ids == k].mean(axis=0) for k in np.unique(ids)])


def estimate(ids, x, y):
    # Explicit intercept column in augmented least squares.
    mu = group(ids, x).mean(axis=0)
    sd = np.sqrt(group(ids, (x - mu) ** 2).mean(axis=0))
    sd[sd < 1e-10] = 1.0
    design = np.column_stack([np.ones(len(x)), (x - mu) / sd])
    scale = np.array([np.sqrt(1 / (np.sum(ids == i) * len(set(ids)))) for i in ids])
    a = np.vstack([scale[:, None] * design, np.sqrt(0.1) * np.eye(design.shape[1])[1:]])
    b = np.vstack([scale[:, None] * y, np.zeros((x.shape[1], 4))])
    fit = np.linalg.lstsq(a, b, rcond=None)[0]
    return mu, sd, fit


def predict(x, model):
    mu, sd, params = model
    return params[0] + ((x - mu) / sd) @ params[1:]


def regress(ids, x, y):
    result = np.empty_like(y)
    for person in np.unique(ids):
        mask = ids == person
        model = estimate(ids[~mask], x[~mask], y[~mask])
        result[mask] = predict(x[mask], model)
    return result


def groups(ids, stamps, x):
    repeat, history = [], []
    for i in range(len(stamps)):
        earlier = [
            j
            for j in range(i)
            if ids[i] == ids[j] and (stamps[i] - stamps[j]).total_seconds() >= 43200
        ]
        if not earlier:
            continue
        equal = [j for j in earlier if x[j, 3] == x[i, 3]]
        history.append((i, earlier))
        if len(equal) == 1:
            repeat.append((i, equal))
    return repeat, history


def fraction(ids, residual, visits):
    people = defaultdict(list)
    for target, prior in visits:
        avg = residual[prior].mean(axis=0)
        people[ids[target]].append([avg @ residual[target], avg @ avg])
    effect, power = sum(np.mean(v, axis=0) for v in people.values())
    return min(max(effect / power, 0), 1)


def verify_comparison(ids, actual, ref, adjust, report):
    deltas = group(ids, (abs(adjust - actual) - abs(ref - actual)).mean(axis=1))
    check(deltas.mean(), report["delta"])
    check((deltas < 0).sum(), report["improved"])
    samples = np.random.default_rng(27183).choice(deltas, (10000, len(deltas)))
    check(np.percentile(samples.mean(axis=1), [2.5, 97.5]), report["interval"])


def get(name):
    return json.loads(
        (ROOT / ("meal_heart_" + name + ".json")).read_text(encoding="utf-8")
    )


def verify(rows, long):
    label = "long" if long else "main"
    scores = get("results")[label]
    memory = get("memory_results")[label]
    ids, stamps, x, y = series(rows, long)
    check(
        [len(ids), len(np.unique(ids))], [scores["all"]["episodes"], scores["all"]["n"]]
    )
    base = regress(ids, x, y)
    context = regress(ids, x[:, :3], y)
    check(
        group(ids, abs(y - base)).mean(axis=0),
        scores["all"]["models"]["ridge"]["errorByTime"],
    )
    verify_comparison(ids, y, context, base, scores["primary"]["ridgeVsContext"])
    residual = y - base
    repeats, histories = groups(ids, stamps, x)
    if not long:
        for key, k in (("context", 3), ("ridge", 7)):
            model = get("fit")[key]
            mu, sd, f = estimate(ids, x[:, :k], y)
            check(mu, model["center"])
            check(sd, model["scale"])
            check(f[0], model["mean"])
            check(f[1:], model["slopes"])
        check(fraction(ids, residual, repeats), get("fit")["gain"])
        check(fraction(ids, residual, histories), get("memory_fit")["all"]["mean"])
    gains = {}
    for k in np.unique(ids):
        use = ids != k
        error = y[use] - regress(ids[use], x[use], y[use])
        visits = groups(ids[use], stamps[use], x[use])
        gains[k] = [fraction(ids[use], error, z) for z in visits]
    for index, visits in enumerate([repeats, histories]):
        j = np.array([t for t, _ in visits])
        adj = base[j] + np.array(
            [gains[ids[t]][index] * residual[prior].mean(axis=0) for t, prior in visits]
        )
        if index == 0:
            comparison = scores["primary"]["memoryVsRidge"]
            ref = scores["repeat"]["models"]["memory"]
        else:
            comparison = memory["online"]["comparisons"]["meanFit-none"]
            ref = memory["online"]["models"]["meanFit"]
        check(group(ids[j], abs(y[j] - adj)).mean(axis=0), ref["errorByTime"])
        verify_comparison(ids[j], y[j], base[j], adj, comparison)
    print(
        label,
        "meal times, person folds, full and context ridge, history gains, repeat and all-past contrasts match",
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    raw = list(load_tables(p.parse_args().archive))
    for long in (False, True):
        verify(raw, long)
