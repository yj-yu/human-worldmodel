"""Can the current facade positions improve 30-minute indoor CO2 forecasts?"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from .window_data import ZONES, load
else:
    from window_data import ZONES, load

PENALTY = 0.001


def features(d, with_window):
    """The target column and all future window commands are excluded."""
    x = d.now.to_numpy() - 420
    hour = 2 * np.pi * d.hour.to_numpy() / 24
    season = 2 * np.pi * d.season.to_numpy() / 365.25
    controls = np.column_stack(
        (
            np.sin(hour),
            np.cos(hour),
            np.sin(season),
            np.cos(season),
            d.weekend,
            d.temperature,
            d.wind,
            d.rain,
            np.eye(len(ZONES))[d.zone],
        )
    )
    columns = [
        x,
        np.maximum(x - 130, 0),
        np.maximum(x - 280, 0),
        d.delta5,
        d.delta15,
        controls,
        controls * x[:, None],
    ]
    if with_window:
        w = d.window.to_numpy()
        columns.extend(
            (w, w * x, w * d.delta15, w * d.wind, w * abs(22 - d.temperature))
        )
    return np.column_stack(columns)


def train(d, with_window):
    x = features(d, with_window)
    centre = x.mean(axis=0)
    scale = x.std(axis=0)
    scale[scale == 0] = 1
    x = (x - centre) / scale
    y = (d.target - d.now).to_numpy()
    intercept = y.mean()
    matrix = x.T @ x + len(x) * PENALTY * np.eye(x.shape[1])
    coef = np.linalg.solve(matrix, x.T @ (y - intercept)) / scale
    return float(intercept - centre @ coef), coef


def forecasts(d, models):
    return {
        "hold": d.now.to_numpy(),
        "slope": (d.now + 2 * d.delta15).to_numpy(),
        **{
            ("window" if enabled else "history"): d.now.to_numpy()
            + intercept
            + features(d, enabled) @ coef
            for enabled, (intercept, coef) in models.items()
        },
    }


def intervals(delta, day, block, n=10000, days=365):
    # Pair at a zone-time, then sum the loss differences and counts over
    # days. Reuse each sampled day across all zones, including missing ones.
    values = np.column_stack(
        (
            np.bincount(day, weights=delta, minlength=days),
            np.bincount(day, minlength=days),
        )
    )
    prefix = np.vstack((np.zeros(2), np.tile(values, (2, 1)).cumsum(axis=0)))
    size = np.minimum(block, days - np.arange(0, days, block))
    starts = np.random.default_rng(9031).integers(0, days, size=(n, len(size)))
    loss, count = (prefix[starts + size] - prefix[starts]).sum(axis=1).T
    if count.min() == 0:
        raise ValueError("No matched rows in a bootstrap sample")
    return np.percentile(loss / count, [2.5, 97.5]).round(4).tolist()


def metrics(errors):
    return {
        "mae": round(float(np.abs(errors).mean()), 4),
        "rmse": round(float(np.mean(errors**2) ** 0.5), 4),
        "bias": round(float(np.mean(errors)), 4),
    }


def describe(errors, days, mask):
    stats = {k: metrics(e[mask]) for k, e in errors.items()}
    delta = (np.abs(errors["window"]) - np.abs(errors["history"]))[mask]
    return {
        "n": int(mask.sum()),
        "days": len(np.unique(days[mask])),
        "ppm": stats,
        "window_minus_history_mae": round(float(delta.mean()), 4),
        "ci95_7_days": intervals(delta, days[mask], 7),
        "ci95_28_days": intervals(delta, days[mask], 28),
    }


def coverage(d, slots):
    return {
        "matched": len(d),
        "possible": int(slots.sum() * len(ZONES)),
        "by_month": {
            int(m): [int((d.month == m).sum()), int(n * len(ZONES))]
            for m, n in slots.items()
        },
        "by_zone": {
            z: [int((d.zone == i).sum()), int(slots.sum())] for i, z in enumerate(ZONES)
        },
    }


def report(root, download=False):
    first, train_slots = load(root, 2024, download)
    models = {enabled: train(first, enabled) for enabled in [False, True]}
    second, test_slots = load(root, 2025, download)
    day = second.day.to_numpy()
    errors = {
        k: pred - second.target.to_numpy()
        for k, pred in forecasts(second, models).items()
    }

    def split(mask):
        return {k: metrics(v[mask]) for k, v in errors.items()}

    return {
        "source": "Harvard CGBC at GSD, HouseZero, CC BY 4.0. Derived matched counts and errors.",
        "train_doi": "10.6084/m9.figshare.30260233.v1",
        "test_doi": "10.6084/m9.figshare.32790984.v1",
        "train": coverage(first, train_slots),
        "test": coverage(second, test_slots),
        "features": [len(coef) for _, coef in models.values()],
        "overall": describe(errors, day, np.ones(len(day), dtype=bool)),
        "elevated": describe(errors, day, second.now.to_numpy() >= 700),
        "zone_ppm": {
            z: split((second.zone == i).to_numpy()) for i, z in enumerate(ZONES)
        },
        "month_ppm": {
            int(m): split((second.month == m).to_numpy()) for m in test_slots.index
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="External cache of the two releases")
    parser.add_argument(
        "--download", action="store_true", help="Fetch missing CSVs from Figshare"
    )
    args = parser.parse_args()
    print(json.dumps(report(args.root, args.download), indent=2, sort_keys=True))
