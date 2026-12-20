"""Compare two locked simulations with the external Hall et al. breakfasts.

Pass only the S6 Data path, kept outside the repository. The simulator sees
fixed S5 Table meal parameters, never a participant id or a sensor trace.
This script outputs aggregate statistics only. Protocol in README.md.
"""
from __future__ import annotations

import argparse
import csv
from collections import defaultdict
from datetime import datetime
from hashlib import file_digest
import json
from math import isfinite
from pathlib import Path
from statistics import median

S6 = "fc2173e903216dd119652284a5ee0b196fd365f7796432fe67c85993592096c9"
# S5 Table, Hall et al. 2018. Total carbohydrate, fat, protein, fiber, all g.
RECIPES = {"CF": (54, 2.5, 11, 3.3), "PB": (51, 20, 18, 12), "Bar": (48, 18, 9, 6)}
BASE = [-15, -10, -5]
TIMES = list(range(15, 121, 15))


def window(rows):
    """Return paired changes, or None for an incomplete meal series."""
    grouped = defaultdict(list)
    for when, value in rows:
        grouped[when]
        try:
            g = float(value)
        except (TypeError, ValueError):
            continue
        if isfinite(g):
            grouped[when].append(g)
    if not grouped or (max(grouped) - min(grouped)).total_seconds() != 10800:
        return None
    first = min(grouped)
    samples = {(t-first).total_seconds()/60-30: median(v) for t, v in grouped.items() if v}
    if not all(t in samples for t in BASE + TIMES):
        return None
    before = median(samples[t] for t in BASE)
    return [samples[t] - before for t in TIMES]


def windows(source: Path):
    with source.open("rb") as data:
        if file_digest(data, "sha256").hexdigest() != S6:
            raise ValueError("Unexpected S6 Data version")
    groups = defaultdict(list)
    with source.open(encoding="utf-8") as data:
        for row in csv.DictReader(data, delimiter="\t"):
            key = row["userID"], row["Meal"]
            groups[key].append((datetime.fromisoformat(row["time"]), row["GlucoseValue"]))
    for (idx, meal), series in groups.items():
        kind, number = meal.split()
        if kind not in RECIPES or number not in {"1", "2"}:
            raise ValueError("Unexpected meal class")
        deltas = window(series)
        if deltas is not None:
            yield idx, kind, deltas


def recipes():
    for key, (carbs, fat, protein, fiber) in RECIPES.items():
        event = dict(kind="meal", amount=carbs)
        for values in (event, dict(event, protein=protein, fat=fat, fiber=fiber)):
            yield key, dict(person={"mass": 72, "glucose": 90}, event=values, key="glucose", start=480, times=TIMES)


def summarize(data, predictions):
    import numpy as np

    ids, labels, observed = map(np.asarray, zip(*data, strict=True))
    unique = np.unique(ids)
    if len(unique) < 5:
        raise ValueError("Group too small")

    def people(x):
        return np.array([x[ids == i].mean(axis=0) for i in unique])

    plain, mixed = (np.array([predictions[k][mode] for k in labels]) for mode in (0, 1))
    error, alt = plain - observed, mixed - observed
    change = people(np.abs(alt) - np.abs(error)).mean(axis=1)
    rng = np.random.default_rng(5143)
    draws = rng.choice(change, size=(10000, len(unique))).mean(axis=1)
    result = dict(
        participants=len(unique), meals=len(data), minutes=TIMES,
        observed_delta_mg_dl=people(observed).mean(axis=0).round(2).tolist(),
        predicted_delta_mg_dl=people(plain).mean(axis=0).round(2).tolist(),
        mixed_delta_mg_dl=people(mixed).mean(axis=0).round(2).tolist(),
        flat_mae_mg_dl=round(float(people(np.abs(observed)).mean()), 2),
        mae_mg_dl=round(float(people(np.abs(error)).mean()), 2),
        mixed_mae_mg_dl=round(float(people(np.abs(alt)).mean()), 2),
        bias_mg_dl=round(float(people(error).mean()), 2),
        mixed_bias_mg_dl=round(float(people(alt).mean()), 2),
        difference_mg_dl=round(float(change.mean()), 2),
        paired_interval=np.quantile(draws, [0.025, 0.975]).round(2).tolist(),
    )
    return result


def evaluate(source: Path):
    from benchmark import simulate

    items = list(recipes())
    runs = simulate([case for key, case in items])
    predictions = defaultdict(list)
    for (key, _), run in zip(items, runs, strict=True):
        predictions[key].append(run)
    data = list(windows(source))
    report = {"all": summarize(data, predictions)}
    for key, (amount, fat, protein, fiber) in RECIPES.items():
        group = [item for item in data if item[1] == key]
        report[key] = summarize(group, predictions)
        report[key]["recipe"] = dict(amount=amount, fat=fat, protein=protein, fiber=fiber)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("s6", type=Path)
    print(json.dumps(evaluate(parser.parse_args().s6), indent=2))
