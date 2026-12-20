"""External meal scoring, with no fitting. Protocol 0c03fe4 and weights 9c92b73.

Source database: Cho, Kim, Bent and Dunn, BIG IDEAs Lab Glycemic Variability
and Wearable Device Data 1.1.3, PhysioNet, ODC Attribution 1.0.
See MEAL_PROTOCOL.md for terms, population, time windows and limitations.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from hashlib import sha256
from math import isfinite
from pathlib import Path
from statistics import median
from urllib.request import urlopen

import numpy as np

if __package__:
    from . import meal_learning as model
else:
    import meal_learning as model


BASE = "https://physionet.org/files/big-ideas-glycemic-wearable/1.1.3/"
SUMS = "d2cd60ae6dd68e2848b06e9e50dc1f17699881121de5a7d6bd35f69210cfc3eb"
WEIGHTS = "da676855a4d766f4e4dbbb3d2373b927a43e7fcdbcd8cbeb8009d4f51335486f"
AGGREGATE = model.HERE / "meal_external.json"
NUTRIENTS = ("total_carb", "total_fat", "protein", "dietary_fiber")
TIMESTAMP = "Timestamp (YYYY-MM-DDThh:mm:ss)"
MINUTE = timedelta(minutes=1)


def checked(path, directory, digest, download):
    """Check bytes before using them, at most one specific version per name."""
    local = directory / path
    if local.is_file():
        data = local.read_bytes()
    elif download:
        with urlopen(BASE + path, timeout=60) as req:
            data = req.read()
    else:
        raise FileNotFoundError(path)
    if sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected file version in external release")
    if not local.exists():
        local.parent.mkdir(exist_ok=True, parents=True)
        local.write_bytes(data)
    return data.decode("utf-8-sig")


def number(value):
    try:
        v = float(value)
    except (ValueError, TypeError):
        return None
    return v if isfinite(v) else None


def date(value):
    try:
        return datetime.fromisoformat(value)
    except (ValueError, TypeError):
        return None


def groups(rows, counts):
    """Group by proximity to the first food rather than adjacent row gaps."""
    events = []
    for r in rows:
        counts["food_rows"] += 1
        t = date(r["time_begin"])
        if t is None:
            counts["invalid_time"] += 1
            continue
        events.append((t, tuple(number(r[k]) for k in NUTRIENTS)))
    groups = []
    for t, values in sorted(events, key=lambda x: x[0]):
        if not groups or t - groups[-1][0] > 5 * MINUTE:
            groups.append((t, []))
        groups[-1][1].append(values)
    return groups


def composition(items):
    if any(x is None or not isfinite(x) or x < 0 for row in items for x in row):
        return None
    c, f, p, b = tuple(map(sum, zip(*items, strict=True)))
    if not (1 <= c <= 160 and f <= 90 and p <= 120 and b <= 50 and b < c):
        return None
    return (c, f, p, b)


def sensor(rows):
    observed = defaultdict(list)
    for r in rows:
        if r["Event Type"] != "EGV":
            continue
        t = date(r[TIMESTAMP])
        y = number(r["Glucose Value (mg/dL)"])
        if t is not None and y is not None:
            observed[t].append(y)
    return {t: median(v) for t, v in observed.items()}


def readings(t, keys, observed):
    """Endpoint medians and causal update operate on different time windows."""
    before = keys[bisect_left(keys, t - 15 * MINUTE) : bisect_left(keys, t)]
    if len(before) < 2:
        return "baseline", None
    start = median(observed[k] for k in before)
    changes = []
    for horizon in model.TIMES:
        at = t + horizon * MINUTE
        points = keys[
            bisect_left(keys, at - 2.5 * MINUTE) : bisect_right(keys, at + 2.5 * MINUTE)
        ]
        if not points:
            return "endpoints", None
        nearest = min(points, key=lambda k: (abs(k - at), k))
        changes.append(observed[nearest] - start)
    causal = keys[
        bisect_right(keys, t + 25 * MINUTE) : bisect_right(keys, t + 30 * MINUTE)
    ]
    latest = causal[-1] if causal else None
    update = (
        None if latest is None else ((latest - t) / MINUTE, observed[latest] - start)
    )
    return "included", (changes, update)


def eligible(events, observed, counts):
    keys = sorted(observed)
    for i, (at, items) in enumerate(events):
        counts["onsets"] += 1
        if (i and at - events[i - 1][0] <= 180 * MINUTE) or (
            i + 1 < len(events) and events[i + 1][0] - at <= 120 * MINUTE
        ):
            counts["neighbour"] += 1
            continue
        if not keys or keys[0] > at - 180 * MINUTE or keys[-1] < at + 120 * MINUTE:
            counts["coverage"] += 1
            continue
        food = composition(items)
        if food is None:
            counts["composition"] += 1
            continue
        reason, result = readings(at, keys, observed)
        counts[reason] += 1
        if result is not None:
            yield (food, *result)


def release(directory, download=False):
    root = directory.resolve()
    if root.is_relative_to(model.HERE.parents[1]):
        raise ValueError("Use a data directory outside the repository")
    text = checked("SHA256SUMS.txt", root, SUMS, download)
    hashes = {p: h for h, p in (line.split() for line in text.splitlines())}

    def source(rel):
        return checked(rel, root, hashes[rel], download)

    source("LICENSE.txt")
    counts = Counter()
    cases = []
    for i in range(1, 17):
        counts["files"] += 1
        log = csv.DictReader(io.StringIO(source(f"{i:03}/Food_Log_{i:03}.csv")))
        signals = csv.DictReader(io.StringIO(source(f"{i:03}/Dexcom_{i:03}.csv")))
        if not {"time_begin", *NUTRIENTS}.issubset(log.fieldnames or []):
            counts["nonstandard"] += 1
            continue
        events = groups(log, counts)
        outcomes = sensor(signals)
        cases.extend((i, *item) for item in eligible(events, outcomes, counts))
    if counts["onsets"] != sum(
        counts[k]
        for k in (
            "neighbour",
            "coverage",
            "composition",
            "baseline",
            "endpoints",
            "included",
        )
    ):
        raise ValueError("participant flow mismatch")
    return cases, counts


def update(curves, times, values):
    """Use only the actual time and change of the latest available reading."""
    if (
        not np.isfinite(times).all()
        or not np.isfinite(values).all()
        or np.any(times <= 25)
        or np.any(times > 30)
    ):
        raise ValueError("observation must be in (25,30]")
    at = np.array(
        [
            np.interp(t, np.arange(31), c[:31])
            for t, c in zip(times, curves, strict=True)
        ]
    )
    later = np.array([60, 120])
    prior = curves[:, later]
    held = values[:, None] * np.ones_like(prior)
    adjust = (values - at)[:, None] * np.exp((times[:, None] - later) / 45)
    return {"kinetic": prior, "latest": held, "decay": prior + adjust}


def score(params, cases):
    ids = np.array([r[0] for r in cases])
    foods = np.array([r[1] for r in cases])
    targets = np.array([r[2] for r in cases])
    if len(np.unique(ids)) < 5:
        raise ValueError("insufficient external coverage")
    grid = [model.REFERENCE, tuple(params["kinetic"])]
    x, curves = model.feature_grid(foods, grid)
    estimates, selected = model.predict(params, x, curves, grid)
    scores = model.contrast(ids, targets, estimates)
    training = np.array(list(model.transfer.RECIPES.values()))
    low, high = training.min(axis=0), training.max(axis=0)
    scores["in_box"] = int(((foods >= low) & (foods <= high)).all(axis=1).sum())
    carbs = foods[:, 0] - foods[:, 3]
    within = (carbs >= 39) & (carbs <= 50.7)
    for k, mask in (("within", within), ("outside", ~within)):
        if len(np.unique(ids[mask])) >= 5:
            scores[k] = model.contrast(
                ids[mask], targets[mask], {key: v[mask] for key, v in estimates.items()}
            )
    mask = np.array([r[3] is not None for r in cases])
    if len(np.unique(ids[mask])) >= 5:
        times, values = np.array([r[3] for r in cases if r[3] is not None]).T
        forecasts = update(selected[mask], times, values)
        scores["after_30"] = model.contrast(
            ids[mask], targets[mask, 2:], forecasts, reference="kinetic"
        )
    return scores


def frozen():
    raw = model.FIT.read_bytes()
    if sha256(raw).hexdigest() != WEIGHTS:
        raise ValueError("Evaluation requires the weights fixed at 9c92b73")
    return json.loads(raw)["weights"]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--download", action="store_true")
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    params = frozen()
    cases, counts = release(args.directory, args.download)
    print("Study flow", dict(counts))
    result = score(params, cases)
    artifact = {
        "credit": "Cho, Kim, Bent and Dunn. BIG IDEAs Lab Glycemic Variability and Wearable Device Data 1.1.3, PhysioNet. ODC-By 1.0.",
        "protocol": model.PROTOCOL,
        "model_sha256": WEIGHTS,
        "manifest_sha256": SUMS,
        "counts": dict(sorted(counts.items())),
        **result,
    }
    model.save(AGGREGATE, artifact, args.check)
    print(
        "External participants, meals, inside all training ranges",
        result["people"],
        result["meals"],
        result["in_box"],
    )
    for key in ("all", "within", "outside", "after_30"):
        summary = result if key == "all" else result.get(key)
        if summary:
            print(key, summary["people"], summary["meals"])
            for name, metrics in summary["scores"].items():
                print(name, metrics["mae"], metrics["interval"])


if __name__ == "__main__":
    main()
