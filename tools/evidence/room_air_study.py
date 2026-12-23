"""Temporal and cross-house evaluation of completed-hour PM2.5 forecasts.

See ROOM_AIR_PROTOCOL.md. The output contains aggregate coefficients and
losses only. Nothing in this fit supplies an intervention effect.
"""

from __future__ import annotations

import argparse
import json
import math
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np

if __package__:
    from . import room_air_data as data
else:
    import room_air_data as data

OUTPUT = Path(__file__).with_name("room_air_results.json")
FIT = datetime(2024, 6, 16)
TEST = datetime(2024, 7, 1)
SPAN = 15
SEED = 58291


@dataclass(frozen=True)
class Pairs:
    indoor: np.ndarray
    outdoor: np.ndarray
    future: np.ndarray
    day: np.ndarray

    def design(self, both: bool) -> np.ndarray:
        x = np.column_stack((np.ones(len(self.indoor)), self.indoor, self.outdoor))
        return x if both else x[:, :2]


def pairs(home, start: datetime, days: int = SPAN) -> Pairs:
    indoor, outdoor = home
    table = []
    for hour in range(days * 24 - 1):
        t = start + hour * data.HOUR
        end = t + data.HOUR
        row = indoor.get(t), outdoor.get(t), indoor.get(end)
        if all(x is not None and 0 <= x < math.inf for x in row):
            table.append((*row, (end - start).days))
    if not table:
        raise ValueError("No complete pairs")
    inside, outside, target, block = np.array(table).T
    return Pairs(inside, outside, target, block.astype(int))


def fit(samples: Pairs, both: bool) -> np.ndarray:
    from scipy.optimize import linprog
    from scipy.sparse import eye, hstack

    # Linear program with one positive and one negative residual per pair.
    a = samples.design(both)
    n, p = a.shape
    result = linprog(
        np.r_[np.zeros(p), np.ones(2 * n)],
        A_eq=hstack((a, eye(n), -eye(n)), format="csr"),
        b_eq=samples.future - samples.indoor,
        bounds=[(None, None)] * p + [(0, None)] * (2 * n),
        method="highs",
    )
    if not result.success:
        raise ArithmeticError(result.message)
    return result.x[:p]


def closed(indoor, outdoor):
    # Hourly means treated as states. Same rates as the game's closed
    # window, with no filter and no source inside the dwelling.
    end = 0.84 * 0.5 / 0.71 * outdoor
    return end + (indoor - end) * math.exp(-0.71)


def predict(x: Pairs, model: dict) -> dict:
    return {
        "persistence": x.indoor.copy(),
        "drift": np.maximum(0, x.indoor + model["drift"]),
        "closed": closed(x.indoor, x.outdoor),
        **{
            k: np.maximum(0, x.indoor + x.design(k == "both") @ model[k])
            for k in ("indoor", "both")
        },
    }


def losses(error):
    return {
        "mae": np.abs(error).mean(),
        "rmse": np.sqrt(np.square(error).mean()),
        "bias": error.mean(),
    }


def summary(x: Pairs):
    return {
        "n": len(x.indoor),
        "omitted": SPAN * 24 - 1 - len(x.indoor),
        "mean_min_max": {
            k: [float(np.mean(v)), float(np.min(v)), float(np.max(v))]
            for k, v in [
                ("indoor", x.indoor),
                ("outdoor", x.outdoor),
                ("future", x.future),
            ]
        },
    }


def contrast(delta, day):
    # Every resampling unit is a pair of adjacent calendar days, including
    # nights. A target at 00:00 belongs to the new day. Weight by hours.
    counts = np.bincount(day, minlength=SPAN)
    if not np.all(counts):
        raise ValueError("Missing evaluation day")
    sums = np.bincount(day, weights=delta, minlength=SPAN)
    rng = np.random.Generator(np.random.PCG64(SEED))
    starts = rng.integers(SPAN, size=(10_000, (SPAN + 1) // 2, 1))
    blocks = ((starts + np.arange(2)) % SPAN).reshape(len(starts), -1)[:, :SPAN]
    draws = sums[blocks].sum(axis=1) / counts[blocks].sum(axis=1)
    return {
        "delta_mae": delta.mean(),
        "interval": np.quantile(draws, [0.025, 0.975]).tolist(),
        "days_lower": int(np.sum(sums < 0)),
        "days_tied": int(np.sum(sums == 0)),
        "days": SPAN,
    }


def evaluate(samples, model):
    errors = {k: p - samples.future for k, p in predict(samples, model).items()}
    delta = np.abs(errors["both"]) - np.abs(errors["indoor"])
    return {
        **summary(samples),
        "errors": {k: losses(e) for k, e in errors.items()},
        "both_minus_indoor": contrast(delta, samples.day),
    }


def analyse(home1, home2):
    train = pairs(home1, FIT)
    model = {
        "drift": float(np.median(train.future - train.indoor)),
        "indoor": fit(train, False).tolist(),
        "both": fit(train, True).tolist(),
    }
    return {
        "doi": f"10.17632/{data.TEXAS}.2",
        "fit": {**summary(train), "model": model},
        "transfer": evaluate(pairs(home2, TEST), model),
        "temporal": evaluate(pairs(home1, TEST), model),
    }


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return round(float(x), 8)
    return x


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    source = args.directory / f"{data.TEXAS}-v2.zip"
    values = analyse(
        *(data.home_hours(raw) for raw in data.verified(source, data.TEXAS))
    )
    report = rounded(values)
    data.write_or_check(
        OUTPUT, json.dumps(report, indent=2, allow_nan=False) + "\n", args.check
    )
    for key in ("transfer", "temporal"):
        print(key, report[key]["n"], report[key]["both_minus_indoor"])


if __name__ == "__main__":
    main()
