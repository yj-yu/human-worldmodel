"""Apply the frozen HAPT clocks to held-out participants (BED_PROTOCOL.md)."""

from __future__ import annotations

import argparse
import json
from itertools import product
from pathlib import Path

import numpy as np

if __package__:
    from . import bed_motion as bed
else:
    import bed_motion as bed

OUTPUT = bed.HERE / "bed_results.json"
BOOT = 5000
SEED = 8064
ACTIONS = tuple(bed.ACTIONS.values())


def pairs(values):
    return sorted(
        set.intersection(*({p for p, d in values if d == action} for action in ACTIONS))
    )


def coverage(values):
    counts = {}
    for a in ACTIONS:
        chosen = [bouts for (_, d), bouts in values.items() if a == d]
        times = [t for bouts in chosen for _, t in bouts]
        counts[a] = {
            "people": len(chosen),
            "bouts": len(times),
            "range_seconds": [min(times), max(times)],
            "repeats": [min(map(len, chosen)), max(map(len, chosen))],
        }
    return {"both": len(pairs(values)), **counts}


def clocks(train):
    summary = bed.fit(train)
    # Paired pooled median gives both directions equal weight for each person.
    pooled = float(
        np.median(
            [
                np.mean([np.mean([t for _, t in train[p, a]]) for a in ACTIONS])
                for p in pairs(train)
            ]
        )
    )
    models = {}
    for a, opposite in zip(ACTIONS, reversed(ACTIONS), strict=True):
        phase = np.asarray(summary[a]["phase"])
        reverse = 1 - np.asarray(summary[opposite]["phase"])[::-1]
        u = bed.TIMES
        models[a] = {
            "phase": {
                "separate": phase,
                "pooled": (phase + reverse) / 2,
                "reverse": reverse,
                "linear": u,
                "jerk": u**3 * (10 - 15 * u + 6 * u**2),
            },
            "seconds": {
                "separate": summary[a]["seconds"],
                "pooled": pooled,
                "reverse": summary[opposite]["seconds"],
            },
        }
    return models


def interior(curve, trim):
    """Renormalize on the central 90% and keep 99 interior queries."""
    if trim:
        query = 0.05 + 0.9 * bed.TIMES
        curve = np.interp(query, bed.TIMES, curve)
        curve = (curve - curve[0]) / (curve[-1] - curve[0])
    return curve[1:-1]


def errors(people, models, target="phase", trim=False):
    people_ids = pairs(people)
    results = {}
    for name in models[ACTIONS[0]][target]:
        directions = []
        for a in ACTIONS:
            prediction = models[a][target][name]
            column = []
            for p in people_ids:
                bouts = people[p, a]
                if target == "phase":
                    x = interior(prediction, trim)
                    value = 100 * np.mean(
                        [np.abs(x - interior(y, trim)) for y, _ in bouts]
                    )
                else:
                    value = np.mean([abs(t - prediction) for _, t in bouts])
                column.append(value)
            directions.append(column)
        results[name] = np.array(directions).T
    return results


def comparison(errors, reference="separate"):
    n = len(errors[reference])
    rng = np.random.Generator(np.random.PCG64(SEED))
    indices = rng.integers(n, size=(BOOT, n))
    summary = {}
    for model, error in errors.items():
        result = dict(zip(ACTIONS, error.mean(axis=0), strict=True))
        result["both"] = error.mean()
        if model != reference:
            delta = errors[reference] - error
            for name, values in zip(
                (*ACTIONS, "both"), (*delta.T, delta.mean(axis=1)), strict=True
            ):
                # No ties may be broken by floating point round-off.
                result[name + "_minus_baseline"] = {
                    "delta": values.mean(),
                    "interval": np.quantile(
                        values[indices].mean(axis=1), [0.025, 0.975]
                    ).tolist(),
                    "wins": int(np.sum(values < -1e-12)),
                    "ties": int(np.sum(np.abs(values) <= 1e-12)),
                }
        summary[model] = result
    return summary


def evaluate(archive):
    training = bed.load(archive, "Train")
    train = bed.observations(training)
    if bed.asset(bed.fit(train)) != bed.ASSET.read_text():
        raise ValueError("Unfrozen training fit")
    models = clocks(train)
    testing = bed.load(archive, "Test")
    test = bed.observations(testing)
    report = {
        "train": coverage(train),
        "test": coverage(test),
        "duration": {a: models[a]["seconds"] for a in ACTIONS},
        "phase_pp": comparison(errors(test, models)),
        "central_pp": comparison(errors(test, models, trim=True)),
        "time_mae_s": comparison(errors(test, models, "seconds")),
        "boundary": [],
    }
    for start, end in product((-1, 0, 1), repeat=2):
        m = clocks(bed.observations(training, start, end))
        shifted = bed.observations(testing, start, end)
        record = {"start": start, "end": end}
        for key, target, trim in [
            ("phase_pp", "phase", False),
            ("central_pp", "phase", True),
            ("time_mae_s", "seconds", False),
        ]:
            err = errors(shifted, m, target, trim)
            record[key] = {name: loss.mean() for name, loss in err.items()}
        report["boundary"].append(record)
    return report


def rounded(value):
    if isinstance(value, dict):
        return {k: rounded(v) for k, v in value.items()}
    if isinstance(value, list):
        return [rounded(v) for v in value]
    if isinstance(value, float):
        return round(float(value), 8)
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    study = rounded(evaluate(args.archive))
    data = json.dumps(study, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text() != data:
            raise SystemExit("Results changed")
    else:
        OUTPUT.write_text(data)
    for key in ("phase_pp", "central_pp", "time_mae_s"):
        print(key)
        for name, values in study[key].items():
            print(
                name,
                *(values[k] for k in (*ACTIONS, "both")),
                values.get("both_minus_baseline", ""),
            )


if __name__ == "__main__":
    main()
