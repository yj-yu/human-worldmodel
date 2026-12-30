"""Learn the two meal sensor readouts on Stanford and Duke only.

Usage and locked methods are in SENSOR_PROTOCOL.md. The command accepts
no test-set paths. Raw files and person-level states stay out of Git.
"""

from __future__ import annotations

import argparse
import csv
import io
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from statistics import median

import numpy as np

if __package__:
    from . import sensor_model as model
    from . import sensor_study as study
    from . import transfer
else:
    import sensor_model as model
    import sensor_study as study
    import transfer


def stanford(source, counts):
    rows = defaultdict(list)
    # Verify the exact source and the earlier complete-window definition.
    accepted = list(transfer.windows(source))
    with source.open(encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            key = row["userID"], row["Meal"]
            rows[key].append((datetime.fromisoformat(row["time"]), row["GlucoseValue"]))
    counts["windows"] = len(rows)
    counts["complete"] = len(accepted)
    for (person, name), points in rows.items():
        if transfer.window(points) is None:
            continue
        origin = min(t for t, _ in points) + 30 * study.MINUTE
        obs = defaultdict(list)
        for t, raw in points:
            y = study.duke.number(raw)
            if y is not None:
                obs[(t - origin) / study.MINUTE].append(y)
        base = median(median(obs[t]) for t in transfer.BASE)
        values = {t: median(v) - base for t, v in obs.items() if 0 < t <= 120}
        if not study.enough(values):
            counts["early"] += 1
            continue
        counts["included"] += 1
        yield study.Episode(
            "S" + person,
            transfer.RECIPES[name.split()[0]],
            np.array(sorted(values.items())),
            (values[60], values[120]),
        )
    if counts["complete"] != counts["included"] + counts["early"]:
        raise ValueError("Stanford flow mismatch")


def duke(directory, counts, *, on_history=None):
    # Use the earlier release reader to verify the files before extracting
    # full-resolution training signals. No new ingest rules for these logs.
    legacy, _ = study.duke.release(directory)
    counts["complete"] = len(legacy)
    manifest = study.duke.checked("SHA256SUMS.txt", directory, study.duke.SUMS, False)
    hashes = {p: h for h, p in (line.split() for line in manifest.splitlines())}

    def read(prefix, kind):
        path = f"{prefix}/{kind}_{prefix}.csv"
        body = study.duke.checked(path, directory, hashes[path], False)
        return csv.DictReader(io.StringIO(body))

    for i in range(1, 17):
        prefix = f"{i:03}"
        food = read(prefix, "Food_Log")
        if not {"time_begin", *study.duke.NUTRIENTS}.issubset(food.fieldnames or []):
            counts["nonstandard"] += 1
            continue
        events = study.duke.groups(food, counts)
        observed = study.duke.sensor(read(prefix, "Dexcom"))
        yield from study.isolated(
            "D" + prefix, events, observed, counts, study.meal.TIMES, on_history=on_history
        )
    if counts["complete"] != counts["included"] + counts["early"]:
        raise ValueError("Duke flow mismatch")


def calibration(ids, targets, forecasts, scales):
    w = model.weights(ids)
    quantiles = {}
    for method in model.MODES:
        z = np.abs(targets - forecasts[method]) / scales
        values = []
        for values_at_h in z.T:
            order = np.argsort(values_at_h)
            threshold = np.searchsorted(np.cumsum(w[order]), 0.9)
            values.append(float(values_at_h[order[threshold]]))
        quantiles[method] = values
    return quantiles


def crossfit(cases, curves):
    ids = np.asarray([c.person for c in cases])
    if len(set(ids)) < 2:
        raise ValueError("need two or more people")
    fits = {}
    for person in np.unique(ids):
        keep = ids != person
        signals = [c.signal for i, c in enumerate(cases) if keep[i]]
        fits[person] = model.fit(ids[keep], signals, curves[keep, 0])
    return study.predictions([fits[k] for k in ids], cases, curves)


def train(hall, big):
    for path in (hall, big):
        if path.resolve().is_relative_to(study.meal.HERE.parents[1]):
            raise ValueError("Keep all raw data outside the repository")
    stan, duke_counts = Counter(), Counter()
    cases = [*stanford(hall, stan), *duke(big, duke_counts)]
    if stan["complete"] != 120 or duke_counts["complete"] != 150:
        raise ValueError("Unexpected development release")
    ids = [c.person for c in cases]
    targets = np.asarray([c.target for c in cases])
    curves = study.inputs(cases)
    held_out, scales = crossfit(cases, curves)
    q = calibration(ids, targets, held_out, scales)
    fit = model.fit(ids, [c.signal for c in cases], curves[:, 0])
    for site, flow in [("S", stan), ("D", duke_counts)]:
        flow["people"] = len({i for i in ids if i.startswith(site)})
    return {
        "protocol": study.PROTOCOL,
        "dynamics": study.DYNAMICS,
        "credits": [
            "Hall et al. 2018, Stanford S5 and S6, PLOS Biology, CC BY 4.0.",
            "Cho, Kim, Bent & Dunn. BIG IDEAs Lab Glycemic Variability and Wearable Device Data 1.1.3, PhysioNet. ODC-By 1.0.",
        ],
        "development": {"stanford": dict(stan), "duke": dict(duke_counts)},
        "input_limits": np.column_stack(
            [fn([c.food for c in cases], axis=0) for fn in (np.min, np.max)]
        )
        .round(6)
        .tolist(),
        "peaks": list(model.PEAKS),
        "weights": fit.export(),
        "scale90": {m: np.asarray(v).round(10).tolist() for m, v in q.items()},
        "columns": ["60 min", "120 min", "combined"],
        "leave_one_person_out": study.report(ids, targets, held_out),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("hall", type=Path)
    cli.add_argument("duke", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    data = train(args.hall, args.duke)
    study.meal.save(study.FILE, data, args.check)
    print("Development sample", data["development"])
    report = data["leave_one_person_out"]
    print("Held-out MAE", {k: v["mae"] for k, v in report["scores"].items()})
    print("Difference", report["pairs"]["action-timing"])


if __name__ == "__main__":
    main()
