"""Independent breakfast and cross-device score check with local app weights.

Re-read the archive with the earlier dual-device reader. Rebuild medians over
explicit time slices. Use the Python library's integrated response instead
of the delay-state recursion and solve regressions separately for each target.
Only check totals, report maximum error. See PASSAGE_DEVICES_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import json
from bisect import bisect_left
from collections import Counter
from pathlib import Path
from statistics import median
from zipfile import ZipFile

import numpy as np

from human_worldmodel.learning import passage as app

if __package__:
    from . import prefix_devices as d
else:
    import prefix_devices as d

s = d.a.source


def rebuild(rows):
    times = [r.time for r in rows]
    for item in rows:
        if (
            item.meal != "breakfast"
            or item.consumed != 100
            or item.grams not in s.RECIPES
        ):
            continue
        t = item.time
        left, right = (bisect_left(times, t + off * 60) for off in (-120, 60))
        if times[left:right] != list(range(t - 7200, t + 3600, 60)):
            continue
        if (
            sum(
                r.meal not in ("", "na", "nan", "null") for r in rows[left : left + 150]
            )
            != 1
        ):
            continue

        def bins(channel, starts, left=left):
            result = []
            for offset in starts:
                begin = left + offset + 120
                x = [
                    r.values[channel]
                    for r in rows[begin : begin + 5]
                    if 40 <= r.values[channel] <= 400
                ]
                result.append(median(x) if x else np.nan)
            return np.array(result)

        def part(start, end):
            return np.array([bins(j, range(start, end, 5)) for j in (0, 1)])

        past, seen, next_bins = part(-120, 0), part(0, 15), part(30, 60)
        if any(not np.isfinite(u).all() for u in (past[:, -1], seen, next_bins)):
            continue
        if (np.isfinite(past).sum(axis=1) < 18).any():
            continue
        carbs, protein, fat, _ = item.grams
        yield (
            t % 86400 / 60,
            app.Portion(0, 15, carbs, fat, protein),
            past,
            seen,
            next_bins - seen[:, 2:],
        )


def check(path):
    meals, _ = d.data(path)
    forecasts = d.forecasts(meals, d.Sensor())
    params = app._fit()
    k = np.array(params["second"])
    maximum = 0.0
    n = 0
    by_person = []
    with ZipFile(path) as archive:
        for owner, name in enumerate(
            sorted(z for z in archive.namelist() if s.PATH.fullmatch(z))
        ):
            with archive.open(name) as stream:
                rows = s.rows(stream, Counter())
            diff = []
            for minute, plan, history, seen, truth in rebuild(rows):
                record = meals[n]
                assert (record.person, record.minute) == (owner, minute)
                assert tuple(d.a.DOSES[record.recipe]) == plan.grams
                assert np.array_equal(record.history, history, equal_nan=True)
                assert np.array_equal(record.prefix, seen) and np.array_equal(
                    record.change, truth
                )
                for j in (0, 1):
                    mu = history[j, -1] + 25 * (
                        app._features(history[j], minute, [plan]) @ params["weights"]
                    )
                    values = {}
                    for lag, key in enumerate(["endpoint", "recent", "full"], start=1):
                        start = 3 - lag
                        error = seen[j, start:] - mu[start:3]
                        updates = np.linalg.solve(k[start:3, start:3], error)
                        values[key] = mu[6:] - seen[j, 2] + k[6:, start:3] @ updates
                        maximum = max(
                            maximum,
                            float(np.max(np.abs(values[key] - forecasts[key][n, j]))),
                        )
                    other = truth[1 - j]
                    diff.append(
                        np.mean(
                            (values["recent"] - other) ** 2
                            - (values["endpoint"] - other) ** 2
                        )
                    )
                n += 1
            if diff:
                by_person.append(np.mean(diff))
    assert n == len(meals) and maximum < 1e-9
    result = json.loads(d.DEST.read_bytes())["overall"]
    assert len(by_person) == result["people"] and n == result["starts"]
    assert abs(np.mean(by_person) - result["cross"]["increment"]["mean"]) < 1e-9
    print(
        "Confirmed",
        len(by_person),
        "people,",
        n,
        "breakfasts. Largest forecast difference",
        format(maximum, ".3g"),
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cgmacros", type=Path)
    check(cli.parse_args().cgmacros)
