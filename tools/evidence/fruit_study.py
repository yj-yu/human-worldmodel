"""Evaluate device transfer, signal reconstruction and unseen-meal response.

Only public summaries, coefficients for the full fit, and the trial's design
leave the process. The fitted coefficients never enter held-out scoring.
"""

from __future__ import annotations

import argparse
import json
import os
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import fruit_model as model
    from . import fruit_source as source
    from . import sensor_gap_model as device
    from . import sensor_gap_study as previous
else:
    import fruit_model as model
    import fruit_source as source
    import sensor_gap_model as device
    import sensor_gap_study as previous

DEST = source.HERE / "fruit_transfer.json"
SINGLES = tuple(source.FOODS)
PAIRS = tuple(f"{a}-{b}" for a, b in source.PAIRS)


def panel(meter, sensor):
    t = np.array(source.METER[1:])
    col = t // 15
    return device.concat(
        [
            device.Visit(
                i,
                i * len(SINGLES) + j,
                t,
                sensor[i, j, col],
                sensor[i, j, col - 1],
                meter[i, j, 1:],
                np.full(len(t), np.nan),
            )
            for i in range(meter.shape[0])
            for j in range(len(SINGLES))
        ]
    )


def transfer(meter, sensor):
    d = panel(meter, sensor)
    trained = previous.checkpoint()
    frozen = device.estimates(d.sensor, d.previous, trained)
    y, prior = device.replay(d, frozen)
    keep = np.ones(len(d.time), dtype=bool)
    output = {"all": previous.summary(d, y, keep)}
    for k, mask in [
        ("first", prior == 0),
        ("later", prior > 0),
        ("rising", d.rate >= 1),
        ("stable", np.abs(d.rate) < 1),
        ("falling", d.rate <= -1),
    ]:
        output[k] = previous.summary(d, y, mask)
    for delay in (15, 60):
        alt, _ = device.replay(d, frozen, delay)
        output[f"delay_{delay}"] = previous.summary(d, alt, keep)
    output["conditions"] = {
        label: previous.summary(d, y, (d.record % len(SINGLES)) == i)
        for i, label in enumerate(SINGLES)
    }
    return output


def moments(data):
    """Mean and interval across people. Input must represent the full cohort."""
    if data.shape[0] != source.PEOPLE:
        raise ValueError("Expected complete crossover")
    values = data[previous.indices(len(data))].mean(axis=1)
    q = np.quantile(values, [0.025, 0.975], axis=0)
    return {"mean": data.mean(axis=0).tolist(), "interval": q.tolist()}


def average(y):
    """Average signed increment over 120 minutes. Last axis holds six times."""
    ref = np.concatenate((np.zeros_like(y[..., :1]), y), axis=-1)
    weights = np.diff(source.METER)
    return np.sum((ref[..., :-1] + ref[..., 1:]) * weights, axis=-1) / 240


def summary(target, estimates, comparison):
    if len(target) != source.PEOPLE or not np.all(np.isfinite(target)):
        raise ValueError("Invalid evaluation target")
    scores = {}
    errors = {}
    for key, item in estimates.items():
        if target.shape != item.shape or not np.all(np.isfinite(item)):
            raise ValueError("Bad prediction shape or value")
        diff = (item - target).reshape(len(target), -1)
        errors[key] = np.abs(diff).mean(axis=1)
        scores[key] = {"mae": float(np.mean(errors[key])), "bias": float(np.mean(diff))}
    effects = {}
    for method, reference in comparison:
        effects[method + "_vs_" + reference] = previous.paired(
            errors[method] - errors[reference]
        )
    return {"methods": scores, "contrasts": effects}


def profiles(y, estimates, labels):
    tests = [("corrected", k) for k in ("solver", "zero", "mean", "direct")]
    tests.extend([("direct", "solver"), ("direct", "mean"), ("solver", "zero")])
    score = summary(y, estimates, tests)
    agg = {k: average(v) for k, v in estimates.items()}
    obs = average(y)
    score["duration_mean"] = summary(obs, agg, tests)
    score["minutes"] = {
        str(t): summary(y[..., j], {k: v[..., j] for k, v in estimates.items()}, tests)
        for j, t in enumerate(source.METER[1:])
    }
    conditions = {}
    for i, label in enumerate(labels):
        subset = {k: v[:, i] for k, v in estimates.items()}
        kinds = {k: v[:, i] for k, v in agg.items()}
        conditions[label] = {
            "observed": moments(y[:, i]),
            "predicted": {k: v.mean(0).tolist() for k, v in subset.items()},
            "errors": summary(y[:, i], subset, tests),
            "duration_mean": {
                "observed": moments(obs[:, i]),
                "predicted": {k: float(v.mean()) for k, v in kinds.items()},
                "errors": summary(obs[:, i], kinds, tests),
            },
        }
    score["conditions"] = conditions
    return score


def response(y, estimates, labels):
    return {
        channel: profiles(
            y[..., j], {k: v[..., j] for k, v in estimates.items()}, labels
        )
        for j, channel in enumerate(model.CHANNELS)
    }


def evaluate(meter, sensor, solver):
    y = model.responses(meter, sensor)
    a = transfer(meter, sensor)
    reconstruction = summary(
        y[..., 1],
        model.observations(meter),
        [
            ("tau_9_7", "meter"),
            ("tau_9_7", "shift"),
            ("shift", "meter"),
            ("tau_7_1", "meter"),
            ("tau_20_5", "meter"),
        ],
    )
    x = model.features()
    meals, change, alternatives = model.crossfit(y, x, solver)
    singles = response(y, meals, SINGLES)
    contrasts = response(change, alternatives, PAIRS)
    # Exploration-only fit after every cross-validated prediction is complete.
    w = model.weights(x, solver, y)
    return {
        "plan": source.PLAN,
        "solver_commit": source.LOCK,
        "solver_files": model.FILES,
        "device_checkpoint": previous.FROZEN,
        "source": "Javier Gonzalez, Mendeley Data v1, https://doi.org/10.17632/3m82byt9s3.1. CC BY 4.0.",
        "changes": "Selected measurement times, converted units, calculated agreement and baseline changes, fitted and scored aggregate models.",
        "workbook": source.WORKBOOK,
        "people": len(y),
        "visits": len(y) * len(SINGLES),
        "post_dose_pairs": int(y[..., 0].size),
        "units": "mg/dL",
        "clock_min": list(source.METER),
        "bootstrap": {
            "seed": previous.SEED,
            "people_with_replacement": previous.REPLICATES,
        },
        "devices": a,
        "reconstruction": reconstruction,
        "meals": singles,
        "contrasts": contrasts,
        "exploration": {
            "channels": list(model.CHANNELS),
            "knots_min": list(model.KNOTS),
            "scale": model.SCALE,
            "penalty": model.PENALTY,
            "conditions": {k: list(v) for k, v in source.FOODS.items()},
            "direct": w[:, 0, :].tolist(),
            "correction": w[:, 1, :].tolist(),
        },
    }


def render(directory, download=False):
    meter, sensor = source.read(directory, download)
    result = evaluate(meter, sensor, model.reference())
    return (
        json.dumps(
            previous.numeric(result),
            separators=(",", ":"),
            ensure_ascii=False,
            allow_nan=False,
            sort_keys=True,
        )
        + "\n"
    ).encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    blob = render(args.directory, args.download)
    if args.check or DEST.exists():
        if DEST.read_bytes() != blob:
            raise SystemExit("Unexpected change in locked comparisons")
    else:
        DEST.write_bytes(blob)
    print(DEST.name, sha256(blob).hexdigest())


if __name__ == "__main__":
    main()
