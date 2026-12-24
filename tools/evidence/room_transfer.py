"""Execute ROOM_TRANSFER_PROTOCOL.md on paired living room / bedroom data."""

from __future__ import annotations

import argparse
import json
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from .room_transfer_data import series
else:
    from room_transfer_data import series

DELTA_NS = 300_000_000_000
DAY = 288
LAGS = (0, 1, 2, 3, 6, 12)
OUTPUT = Path(__file__).with_name("room_transfer_results.json")
PLAN = "6b0da21679b1697907ba3adaec5eead8a2100887"
REG = 0.01


@dataclass
class Samples:
    x: np.ndarray
    y: np.ndarray
    times: np.ndarray

    @property
    def days(self):
        return len(np.unique(self.times // DAY))

    @property
    def eligible(self):
        return len(self.y) >= 250 and self.days >= 14


def valid(value):
    return np.isfinite(value) & (value >= 250) & (value <= 5000)


def samples(ns, living, bedroom, matching=False):
    """Use the same complete, consecutive windows for all models in a comparison."""
    if ns.shape != living.shape or ns.shape != bedroom.shape or ns.ndim != 1:
        raise ValueError("Room series lengths differ")
    tick = ns // DELTA_NS
    unique, first, inverse, counts = np.unique(
        ns, return_index=True, return_inverse=True, return_counts=True
    )
    ok = (ns % DELTA_NS == 0) & (counts[inverse] == 1)
    anchors = np.flatnonzero(ns % (6 * DELTA_NS) == 0)
    i = anchors[(anchors >= 12) & (anchors + 6 < len(ns))]
    span = np.arange(-12, 7)
    window = i[:, None] + span
    regular = ok[window] & (tick[window] == tick[i, None] + span)
    i = i[np.all(regular, axis=1)]
    nregular = len(i)
    li = i[:, None] - LAGS
    clean = valid(living[li]).all(axis=1) & valid(living[i + 6]) & valid(bedroom[i])
    i = i[clean]
    npaired = len(i)
    if matching:
        prior = ns[i] - DAY * DELTA_NS
        index = np.searchsorted(unique, prior)
        # The prior timestamp precedes one already in the series.
        j = first[index]
        keep = (ns[j] == prior) & ok[j] & valid(bedroom[j])
        i, j = i[keep], j[keep]
    phase = 2 * math.pi * (tick[i] % DAY) / DAY
    now = living[i]
    cols = [living[i[:, None] - LAGS], np.sin(phase), np.cos(phase), bedroom[i] - now]
    if matching:
        cols.append(bedroom[j] - now)
    result = Samples(np.column_stack(cols), living[i + 6] - now, tick[i])
    audit = {
        "rows": len(ns),
        "origins": len(anchors),
        "incomplete_clock": len(anchors) - nregular,
        "invalid_paired": nregular - npaired,
        "missing_prior": npaired - len(i),
        "used": len(i),
        "days": result.days,
        "eligible": result.eligible,
    }
    return result, audit


def design(data, model):
    if model == "living":
        return data.x[:, :8]
    if model == "both":
        return data.x[:, :9]
    if model == "prior_day":
        return data.x[:, [0, 1, 2, 3, 4, 5, 6, 7, 9]]
    raise ValueError("Unknown room forecast")


def fit(houses, model):
    """Return coefficients in ppm units. Mean loss gives each house equal weight."""
    return fit_ridge([design(h, model) for h in houses], [h.y for h in houses])


def fit_ridge(inputs, targets):
    """One design matrix and response vector per equally weighted training home."""
    x = np.concatenate(inputs)
    y = np.concatenate(targets)
    w = np.concatenate([np.full(len(a), 1 / (len(inputs) * len(a))) for a in inputs])
    center = w @ x
    scale = np.sqrt(w @ ((x - center) ** 2))
    active = x.max(axis=0) > x.min(axis=0)
    scale[~active] = 1
    z = (x - center) / scale
    z[:, ~active] = 0
    target = w @ y
    matrix = z.T * w
    beta = (
        np.linalg.solve(matrix @ z + REG * np.eye(z.shape[1]), matrix @ (y - target))
        / scale
    )
    return np.r_[target - center @ beta, beta]


def predict(held, model, beta):
    return beta[0] + design(held, model) @ beta[1:]


def score(delta):
    return {
        "mae": np.mean(abs(delta)),
        "rmse": np.sqrt(np.mean(delta**2)),
        "bias": np.mean(delta),
    }


def summary(folds, baseline="living", augmented="both"):
    ids = sorted(folds)
    gains = np.array(
        [
            folds[h]["metrics"][baseline]["mae"] - folds[h]["metrics"][augmented]["mae"]
            for h in ids
        ]
    )
    omit = (sum(gains) - gains) / (len(gains) - 1)
    scores = {
        m: {
            metric: np.mean([f["metrics"][m][metric] for f in folds.values()])
            for metric in ("mae", "rmse", "bias")
        }
        for m in folds[ids[0]]["metrics"]
    }
    return {
        "macro": scores,
        "gains": dict(zip(ids, gains, strict=True)),
        "avg_gain": np.mean(gains),
        "positive": int(sum(gains > 0)),
        "omit_one": dict(zip(ids, omit, strict=True)),
        "consistent": bool(
            np.mean(gains) > 0 and min(omit) > 0 and np.mean(gains > 0) >= 0.7
        ),
    }


def evaluate(by_home, matching):
    models = ["living", "both"] + (["prior_day"] if matching else [])
    folds = {}
    for home, held in by_home.items():
        train = [v for k, v in by_home.items() if k != home]
        coefficients = {model: fit(train, model) for model in models}
        metrics = {"persistence": score(-held.y)}
        for model, beta in coefficients.items():
            metrics[model] = score(predict(held, model, beta) - held.y)
        folds[home] = {
            "coefficients": {k: b.tolist() for k, b in coefficients.items()},
            "metrics": metrics,
        }
    out = {"folds": folds}
    if len(folds) >= 5:
        out["comparison"] = summary(folds)
        if matching:
            out["timing"] = summary(folds, "prior_day")
    return out


def run(path, download=False):
    out = {
        "plan": PLAN,
        "source": "10.17632/47gjkbm29h.2",
        "penalty": REG,
        "lag_minutes": [i * 5 for i in LAGS],
    }
    study = dict(series(path, download))
    for name, match in [("paired", False), ("matched", True)]:
        by_home = {}
        report = {}
        for h, (t, l, b) in study.items():
            subset, audit = samples(t, l, b, match)
            report[h] = audit
            if subset.eligible:
                by_home[h] = subset
        out[name] = {"coverage": report}
        if len(by_home) >= 2:
            out[name].update(evaluate(by_home, match))
    return out


def rounded(value):
    if isinstance(value, dict):
        return {k: rounded(v) for k, v in value.items()}
    if isinstance(value, list):
        return [rounded(x) for x in value]
    if isinstance(value, (float, np.floating)):
        return round(float(value), 7)
    return value


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = rounded(run(args.directory, args.download))
    content = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text() != content:
            raise SystemExit("Stale transfer results")
    else:
        OUTPUT.write_text(content)
    for key in ("paired", "matched"):
        print(key)
        for comparison in ("comparison", "timing"):
            if comparison in result[key]:
                r = result[key][comparison]
                print(comparison, r["avg_gain"], r["positive"], r["consistent"])
                print(r["gains"])
                print({k: v["mae"] for k, v in r["macro"].items()})
