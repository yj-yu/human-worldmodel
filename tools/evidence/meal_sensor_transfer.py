"""Transport a frozen Bath model to Hall breakfasts and Duke meals."""

from __future__ import annotations

import argparse
import csv
import io
import json
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
from statistics import median

import numpy as np

if __package__:
    from . import meal_external as duke
    from . import meal_sensor_model as m
    from . import meal_sensor_score as score
    from . import transfer as hall
else:
    import meal_external as duke
    import meal_sensor_model as m
    import meal_sensor_score as score
    import transfer as hall

LOCK = "7fef3fef3048773860a36794e7c5adda1611df44"
SHA = "360eeaebc4e03b742fde798dd7eadfe89c5ca4d915f90003576636507a8e0098"
INTERNAL = "60b52ea9286ccee778f5fe96fd9b6f3c28420a981e0f84bf1ef38c6cf1cdbc1d"
MIN = duke.MINUTE


def frozen():
    text = m.FIT.read_bytes()
    if sha256(text).hexdigest() != SHA:
        raise ValueError("Use the original Bath model")
    data = json.loads(text)
    if not (
        data["plan"] == m.PLAN
        and data["ridge"] == m.RIDGE
        and data["files"] == m.FILES
        and data["z90"] == m.Z
        and data["clock"] == list(m.CLOCK)
        and data["source"] == m.source.WORKBOOK
    ):
        raise ValueError("Different model specification")
    return data["moments"]


def relative_zero(rows):
    """Re-express complete Hall changes relative to an exact onset sample."""
    start = min(t for t, _ in rows) + 30 * MIN
    base = defaultdict(list)
    for t, x in rows:
        delta = (t - start) / MIN
        value = duke.number(x)
        if value is not None:
            base[delta].append(value)
    if not base.get(0):
        return None
    old = median(median(base[t]) for t in hall.BASE)
    return old - median(base[0])


def hall_visits(path):
    if path.resolve().is_relative_to(m.ROOT):
        raise ValueError("Keep the source outside the repository")
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != hall.S6:
        raise ValueError("Unexpected Hall release")
    groups = defaultdict(list)
    for row in csv.DictReader(io.StringIO(raw.decode()), delimiter="\t"):
        when = duke.date(row["time"])
        if when is None:
            raise ValueError("Bad Hall time")
        groups[(row["userID"], row["Meal"])].append((when, row["GlucoseValue"]))
    result = []
    for (subject, episode), rows in groups.items():
        x = hall.window(rows)
        if x is None:
            continue
        food, trial = episode.split()
        if food not in hall.RECIPES or trial not in ("1", "2"):
            raise ValueError("Bad breakfast label")
        result.append((subject, food, x, relative_zero(rows)))
    if [r[:3] for r in result] != list(hall.windows(path)):
        raise ValueError("Hall eligibility changed")
    return result, len(groups)


def hall_test(model, path):
    records, n = hall_visits(path)
    ids, food, change, offset = map(np.array, zip(*records, strict=True))
    reference = m.breakfasts(hall.RECIPES.values())
    by_food = dict(zip(hall.RECIPES, reference, strict=True))
    body = np.stack([by_food[k] for k in food])
    with_zero = np.array([v is not None for v in offset])

    def compare(mask, shift=0):
        values = change[mask] + shift
        return score.evaluate(
            model, ids[mask], values[:, :2], body[mask], values[:, m.COLS]
        )

    return {
        "sha256": hall.S6,
        "available": n,
        "excluded": n - len(records),
        "all": compare(np.ones(len(records), dtype=bool)),
        "matched": compare(with_zero),
        "at_zero": compare(
            with_zero, np.asarray(offset[with_zero], dtype=float)[:, None]
        ),
    }


def prefix(at, keys, signal, delay=0):
    """Each window is open on the left, closed on the right."""
    if delay not in (0, 5):
        raise ValueError("Unknown reporting delay")
    base = keys[bisect_left(keys, at - 15 * MIN) : bisect_left(keys, at)]
    if len(base) < 2:
        return None
    baseline = median(signal[j] for j in base)
    data = []
    for t in (15, 30):
        right = at + (t - delay) * MIN
        index = bisect_right(keys, right) - 1
        if index < 0 or keys[index] <= right - 5 * MIN:
            return None
        data.append(signal[keys[index]] - baseline)
    return data


def duke_visits(directory, download=False):
    # The old reader defines the cohort and the outcome. A second pass
    # checks each record and independently collects the two causal inputs.
    expected, counts = duke.release(directory, download)
    sums = duke.checked("SHA256SUMS.txt", directory, duke.SUMS, False)
    hashes = {p: h for h, p in (line.split() for line in sums.splitlines())}

    def read(rel):
        return csv.DictReader(
            io.StringIO(duke.checked(rel, directory, hashes[rel], False))
        )

    matched = []
    for i in range(1, 17):
        log = read(f"{i:03}/Food_Log_{i:03}.csv")
        if not {"time_begin", *duke.NUTRIENTS}.issubset(log.fieldnames or []):
            continue
        signal = duke.sensor(read(f"{i:03}/Dexcom_{i:03}.csv"))
        keys = sorted(signal)
        events = duke.groups(log, Counter())
        for j, (at, items) in enumerate(events):
            if j and at - events[j - 1][0] <= 180 * MIN:
                continue
            if j + 1 < len(events) and events[j + 1][0] - at <= 120 * MIN:
                continue
            if not keys or keys[0] > at - 180 * MIN or keys[-1] < at + 120 * MIN:
                continue
            food = duke.composition(items)
            if food is None:
                continue
            _, data = duke.readings(at, keys, signal)
            if data is None:
                continue
            obs, update = data
            pair = prefix(at, keys, signal)
            if pair is not None and (update is None or update[1] != pair[1]):
                raise ValueError("Disagreement on the last reading")
            matched.append((i, food, obs, update, pair, prefix(at, keys, signal, 5)))
    if [row[:4] for row in matched] != expected or len(matched) != counts["included"]:
        raise ValueError("Duke visits or targets changed")
    return matched, counts


def duke_test(model, directory, download=False):
    matched, counts = duke_visits(directory, download)
    complete = [row for row in matched if row[4] is not None]
    ids, foods, targets, _, early, late = zip(*complete, strict=True)
    ids = np.asarray(ids)
    reference = m.breakfasts(foods)
    truth = np.asarray(targets)[:, 2:]
    keep = np.array([x is not None for x in late])
    delayed = [r for r in late if r is not None]

    def compare(mask, values):
        return score.evaluate(
            model, ids[mask], np.asarray(values), reference[mask], truth[mask]
        )

    return {
        "sha256": duke.SUMS,
        "flow": dict(counts),
        "missing_prefix": len(matched) - len(complete),
        "all": compare(np.ones(len(complete), dtype=bool), early),
        "matched": compare(keep, np.asarray(early)[keep]),
        "delayed": compare(keep, delayed),
    }


def run(hall_path, duke_dir, download=False):
    model = frozen()
    return {
        "plan": m.PLAN,
        "fit": SHA,
        "commit": LOCK,
        "target": m.TARGET,
        "seed": m.SEED,
        "hall": hall_test(model, hall_path),
        "duke": duke_test(model, duke_dir, download),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("hall", type=Path)
    p.add_argument("duke", type=Path)
    p.add_argument("--download-duke", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    results = run(args.hall, args.duke, args.download_duke)
    score.dump(m.EXT, results, args.check)
    for key in ("hall", "duke"):
        summary = results[key]["all"]
        print(
            key,
            summary["people"],
            summary["visits"],
            score.rounded(summary["contrasts"][m.MAIN + "_vs_decay"]),
        )


if __name__ == "__main__":
    main()
