"""Estimate the prespecified cross-home comparison in ROOM_MOISTURE_PROTOCOL.md."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import room_transfer as ridge
    from .room_transfer_data import read_columns, series
else:
    import room_transfer as ridge
    from room_transfer_data import read_columns, series

PLAN = "f8229aa53cbb63d266854f187a5edaab96beaf6d"
OUTPUT = Path(__file__).with_name("room_moisture_results.json")
ROOMS = (
    "bathroom",
    "bathroom",
    "bathroom",
    "bathroom1",
    "bathroom1",
    "gfbathroom",
    "bathroom",
)
LOCAL = (
    "living",
    "living_change_15",
    "living_change_60",
    "bedroom_minus_living",
    "bedroom_change_15",
    "sin",
    "cos",
)
EXTRA = ("bathroom_minus_living", "bathroom_change_15")


def channels(data, home):
    labels = ("living", "bedroom" if home == 1 else "bedroom1", ROOMS[home - 1])
    fields = tuple(f"{r}_{m}" for r in labels for m in ("temperature", "humidity"))
    return read_columns(data, home, fields)


def pressure(t, rh):
    """Water vapour pressure in hPa. The game uses kPa."""
    return 6.116441 * 10 ** (7.5911386 * t / (t + 240.7263)) * (rh / 100)


def clean(t, rh):
    mask = (
        np.isfinite(t)
        & np.isfinite(rh)
        & (t >= 0)
        & (t <= 50)
        & (rh >= 1)
        & (rh <= 100)
    )
    return pressure(np.where(mask, t, np.nan), np.where(mask, rh, np.nan))


@dataclass
class Events:
    x: dict[str, np.ndarray]
    y: np.ndarray
    tick: np.ndarray

    @property
    def days(self):
        return len(np.unique(self.tick // ridge.DAY))

    @property
    def eligible(self):
        return len(self.y) >= 20 and self.days >= 10


def mark(a, l):
    """Only contemporaneous and earlier values enter the detector."""
    diff = a[3:] - a[:-3]
    excess = diff - (l[3:] - l[:-3])
    return np.r_[np.zeros(3, dtype=bool), (diff >= 2) & (excess >= 1.5)]


def samples(ns, lt, lh, bt, bh, at, ah, matching=False):
    if ns.ndim != 1 or any(v.shape != ns.shape for v in (lt, lh, bt, bh, at, ah)):
        raise ValueError("Sensor columns differ")
    l = clean(lt, lh)
    b = clean(bt, bh)
    a = clean(at, ah)
    tick = ns // ridge.DELTA_NS
    unique, first, inverse, counts = np.unique(
        ns, return_index=True, return_inverse=True, return_counts=True
    )
    grid = ns % ridge.DELTA_NS == 0
    ok = grid & (counts[inverse] == 1)
    span = np.arange(-15, 7)
    i = np.flatnonzero(grid)
    audit = {"rows": len(ns), "origins": len(i)}
    i = i[(i >= 15) & (i + 6 < len(tick))]
    win = i[:, None] + span
    i = i[np.all(ok[win] & (tick[win] == tick[i, None] + span), axis=1)]
    audit["incomplete_clock"] = audit["origins"] - len(i)
    before = len(i)
    history = np.isfinite(a) & np.isfinite(b) & np.isfinite(l)
    i = i[np.all(history[i[:, None] + np.arange(-15, 1)], axis=1)]
    audit["invalid_history"] = before - len(i)
    before = len(i)
    flagged = mark(a, l)
    i = i[flagged[i]]
    audit["no_mark"] = before - len(i)
    audit["marked"] = len(i)
    i = i[~np.any(flagged[i[:, None] - np.arange(1, 13)], axis=1)]
    audit["within_hour"] = audit["marked"] - len(i)
    before = len(i)
    i = i[np.isfinite(l[i + 6])]
    audit["invalid_target"] = before - len(i)
    before = len(i)
    if matching:
        # Use exact labels only. The two values need not be contiguous in storage.
        stamps = ns[i, None] - (ridge.DAY + np.array([0, 3])) * ridge.DELTA_NS
        prior = first[np.searchsorted(unique, stamps)]
        use = np.all((ns[prior] == stamps) & ok[prior] & np.isfinite(a[prior]), axis=1)
        i = i[use]
        previous, earlier = prior[use].T
    audit["missing_prior"] = before - len(i)
    phase = 2 * np.pi * (tick[i] % ridge.DAY) / ridge.DAY
    now = l[i]
    local = np.column_stack(
        [
            now,
            now - l[i - 3],
            now - l[i - 12],
            b[i] - now,
            b[i] - b[i - 3],
            np.sin(phase),
            np.cos(phase),
        ]
    )
    x = {"local": local, "pulse": np.column_stack([local, a[i] - now, a[i] - a[i - 3]])}
    if matching:
        x["prior_day"] = np.column_stack(
            [local, a[previous] - now, a[previous] - a[earlier]]
        )
    else:
        current = pressure(22, ah[i])
        x["fixed"] = np.column_stack(
            [local, current - now, current - pressure(22, ah[i - 3])]
        )
    events = Events(x, l[i + 6] - now, tick[i])
    audit.update(used=len(i), days=events.days, eligible=events.eligible)
    return events, audit


def matrix(predicted, observed):
    limit = pressure(12, 100)
    p, o = predicted > limit, observed > limit
    return {
        "hit": int(sum(p & o)),
        "miss": int(sum(~p & o)),
        "false_alarm": int(sum(p & ~o)),
        "correct_negative": int(sum(~p & ~o)),
    }


def evaluate(homes, matching=False):
    folds = {}
    for house, held in homes.items():
        train = [v for k, v in homes.items() if k != house]
        coefs = {}
        delta = {"hold": np.zeros_like(held.y)}
        for name, design in held.x.items():
            beta = ridge.fit_ridge([v.x[name] for v in train], [v.y for v in train])
            coefs[name] = beta.tolist()
            delta[name] = beta[0] + design @ beta[1:]
        level = held.x["local"][:, 0]
        folds[house] = {
            "mean_change": np.mean(held.y),
            "median_change": np.median(held.y),
            "metrics": {k: ridge.score(pred - held.y) for k, pred in delta.items()},
            "above_12C": {
                k: matrix(pred + level, held.y + level) for k, pred in delta.items()
            },
            "coefficients": coefs,
        }
    results = {"folds": folds}
    if len(folds) >= 5:
        for name in ("local", "hold", "prior_day" if matching else "fixed"):
            results[name + "_vs_pulse"] = ridge.summary(folds, name, "pulse")
    return results


def run(path, download=False):
    results = {
        "plan": PLAN,
        "source": "10.17632/47gjkbm29h.2",
        "pressure_unit": "hPa",
        "threshold": pressure(12, 100),
        "penalty": ridge.REG,
        "features": ["intercept", *LOCAL, *EXTRA],
    }
    tables = dict(series(path, download, reader=channels))
    for name, match in (("primary", False), ("timing", True)):
        by_home, coverage = {}, {}
        for h, columns in tables.items():
            events, coverage[h] = samples(*columns, matching=match)
            if events.eligible:
                by_home[h] = events
        results[name] = {"coverage": coverage}
        if len(by_home) >= 2:
            results[name].update(evaluate(by_home, match))
    return ridge.rounded(results)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    results = run(args.directory, args.download)
    content = json.dumps(results, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text() != content:
            raise SystemExit("Stale room moisture results")
    else:
        OUTPUT.write_text(content)
    for key in ("primary", "timing"):
        panel = results[key]
        print(key, "events", {k: v["used"] for k, v in panel["coverage"].items()})
        for label in ("local", "hold", "prior_day", "fixed"):
            if comp := panel.get(label + "_vs_pulse"):
                print(label, comp["avg_gain"], comp["positive"], comp["consistent"])
                if label == "local":
                    print("MAEs", {k: v["mae"] for k, v in comp["macro"].items()})
