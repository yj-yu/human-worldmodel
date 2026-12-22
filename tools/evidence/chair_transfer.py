"""Transfer of chair motion between two optical laboratories. See CHAIR.md."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from .chair_data import RATE, load
else:
    from chair_data import RATE, load


DIRECTIONS = ("rise", "lower")
CHANNELS = ("height", "setback", "lean")
PHASE = np.linspace(0, 1, 101)
SEED = 1729


def smooth(x, rate):
    """Offline only. Fill a short internal dropout before triangular smoothing."""
    x = x.copy()
    t = np.arange(len(x))
    for y in x.reshape(len(x), -1).T:
        valid = np.flatnonzero(np.isfinite(y))
        for left in np.flatnonzero(
            (np.diff(valid) > 1) & (np.diff(valid) <= 1 + round(0.1 * rate))
        ):
            a, b = valid[left : left + 2]
            y[a:b] = np.interp(t[a:b], [a, b], [y[a], y[b]])
    ramp = np.arange(1, round(0.05 * rate) + 2)
    w = np.r_[ramp, ramp[-2::-1]]
    return np.apply_along_axis(
        lambda y: np.convolve(y, w / w.sum(), "valid"),
        0,
        np.pad(x, ((len(ramp) - 1,) * 2, (0, 0), (0, 0), (0, 0)), mode="edge"),
    )


def state(x, *, strict=False, offline=False):
    """One state per sample. Online coordinates use only the current frame."""
    feet = x[:, 4] - x[:, 3]
    span = np.linalg.norm(feet, axis=2)
    use = (span >= 0.11) & (span <= 0.38)
    heading = np.where(use[:, :, None], feet[:, :, :2], 0).sum(axis=1)
    mag = np.linalg.norm(heading, axis=1)
    ok = (mag > 0.04) & (use.sum(axis=1) >= (2 if strict else 1))
    heading = heading / np.maximum(mag, 0.001)[:, None]
    if offline and ok.any():
        h = np.median(heading[ok], axis=0)
        if np.linalg.norm(h) < 0.5:
            raise ValueError("Ambiguous forward axis")
        heading[:] = h / np.linalg.norm(h)
    hip, shoulder, ankle = x[:, :3].mean(axis=2).transpose(1, 0, 2)
    trunk = shoulder - hip
    length = np.linalg.norm(trunk, axis=1)
    height = hip[:, 2]
    ok &= (
        (height >= 0.25)
        & (height <= 1.4)
        & (length >= 0.25)
        & (length <= 0.85)
        & (trunk[:, 2] > 0)
    )
    lean = np.arctan2((trunk[:, :2] * heading).sum(axis=1), trunk[:, 2])
    forward = ((hip - ankle)[:, :2] * heading).sum(axis=1)
    values = np.stack([height, forward, np.sin(lean), np.cos(lean)], axis=-1)
    values[~ok | ~np.isfinite(values).all(axis=1)] = np.nan
    return values


def cross(y, i, threshold):
    return i + (threshold - y[i]) / (y[i + 1] - y[i])


def spans(y):
    """Alternating outside bands. A false start resets the departure."""
    outside = np.flatnonzero((y <= 0.1) | (y >= 0.9))
    side = y[outside] >= 0.9
    for i in np.flatnonzero(side[1:] != side[:-1]):
        a, b = outside[i : i + 2]
        low, high = (0.9, 0.1) if side[i] else (0.1, 0.9)
        yield int(side[i]), cross(y, a, low), cross(y, b - 1, high)


@dataclass
class Shape:
    curves: np.ndarray
    duration: np.ndarray


def shapes(x, rate, counts, strict=False):
    values = state(smooth(x, rate), strict=strict, offline=True)
    height, forward, s, c = values.T
    if not np.isfinite(height).any():
        counts["empty_record"] += 1
        return None
    lo, hi = np.nanpercentile(height, [10, 90])
    if not 0.15 <= hi - lo <= 0.65:
        counts["excursion"] += 1
        return None
    z = (height - lo) / (hi - lo)
    lean = np.rad2deg(np.arctan2(s, c))

    def relative(v):
        return v - np.median(v[z > 0.9])

    obs = np.stack(
        [100 * z, -100 * relative(forward) / (hi - lo), relative(lean)], axis=1
    )
    valid = np.isfinite(obs).all(axis=1)
    buckets = [[], []]
    times = np.arange(len(x))
    for direction, a, b in spans(z):
        length = b - a
        if not np.isfinite(length) or not 0.15 <= length / rate <= 2.5:
            counts["duration_or_gap"] += 1
            continue
        u = a + (PHASE * 2 - 0.5) * length
        if u[0] < 0 or u[-1] > times[-1]:
            counts["edge"] += 1
            continue
        if not valid[int(u[0]) : int(np.ceil(u[-1])) + 1].all():
            counts["missing"] += 1
            continue
        curve = np.stack([np.interp(u, times, v) for v in obs.T], axis=1)
        counts[DIRECTIONS[direction]] += 1
        buckets[direction].append((curve, 2 * length / rate))
    if not all(buckets):
        counts["unpaired_record"] += 1
        return None
    return [
        Shape(np.stack(curves), np.array(seconds))
        for curves, seconds in map(zip_strict, buckets)
    ]


def zip_strict(rows):
    return zip(*rows, strict=True)


def template(train):
    rows = [x for x in train if x is not None]
    personal = np.stack([[np.median(v.curves, axis=0) for v in pair] for pair in rows])
    elapsed = np.array([[np.median(v.duration) for v in pair] for pair in rows])
    pooled = np.median(0.5 * (personal[:, 0] + personal[:, 1, ::-1]), axis=0)
    return (
        np.median(personal, axis=0),
        np.stack([pooled, pooled[::-1]]),
        np.median(elapsed, axis=0),
    )


def minimum_jerk():
    # Map 25% and 75% of this window to the two observed crossings.
    def f(t):
        return t**3 * (10 + t * (-15 + 6 * t))

    t = np.linspace(0, 1, 10001)
    first = np.interp(0.1, f(t), t)
    h = 100 * f(np.clip(first + (PHASE - 0.25) * 2 * (1 - 2 * first), 0, 1))
    up = np.zeros((len(h), 3))
    up[:, 0] = h
    return np.stack([up, up[::-1]])


def paired(difference):
    values = np.asarray(difference)
    rng = np.random.default_rng(SEED)
    s = rng.choice(values, size=(10000, len(values)), replace=True).mean(axis=1)
    return {
        "mean": float(values.mean()),
        "ci95": np.percentile(s, [2.5, 97.5]).tolist(),
        "lower": int((values < 0).sum()),
    }


def without(train, i, external):
    return train if external else train[:i] + train[i + 1 :]


def shape_report(train, test, external):
    errors = []
    null = minimum_jerk()
    for i, pair in enumerate(test):
        if pair is None:
            continue
        direct, common, _ = template(without(train, i, external))
        alternatives = np.stack([direct, common, direct[::-1, ::-1], null])
        errors.append(
            [
                np.abs(v.curves[None] - alternatives[:, d, None]).mean(axis=(1, 2))
                for d, v in enumerate(pair)
            ]
        )
    err = np.stack(errors)
    models = ["direction", "pooled", "reverse", "simple"]

    def summary(e):
        return {
            model: dict(zip(CHANNELS, row.tolist(), strict=True))
            for model, row in zip(models, e, strict=True)
        }

    both = err.mean(axis=1)
    return {
        "people": len(err),
        "scored": {
            name: sum(len(row[d].duration) for row in test if row)
            for d, name in enumerate(DIRECTIONS)
        },
        "mae": summary(both.mean(axis=0)),
        **{k: summary(err[:, d].mean(axis=0)) for d, k in enumerate(DIRECTIONS)},
        "direction_minus_pooled_lean": paired(both[:, 0, 2] - both[:, 1, 2]),
        "direction_minus_reverse_lean": paired(both[:, 0, 2] - both[:, 2, 2]),
    }


@dataclass
class Forecast:
    inputs: np.ndarray
    targets: np.ndarray
    velocity: np.ndarray


def windows(x, rate, strict=False):
    if rate % 20:
        raise ValueError("Need a multiple of 20 Hz")
    s = state(x[:: rate // 20], strict=strict)
    # Inputs at -200,-150,-100,-50,0 ms. Only the label uses +250 ms.
    i = np.arange(4, len(s) - 5)
    history = s[i[:, None] + np.arange(-4, 1)]
    x = np.column_stack([s[i], np.diff(history, axis=1).reshape(len(i), 16)])
    y = s[i + 5, 0] - s[i, 0]
    v = (s[i, 0] - s[i - 2, 0]) / 0.1
    ok = np.isfinite(x).all(axis=1) & np.isfinite(y)
    return Forecast(x[ok], y[ok], v[ok])


def fit(train):
    usable = [p for p in train if len(p.inputs)]
    x = np.concatenate([p.inputs for p in usable])
    y = np.concatenate([p.targets for p in usable])
    w = np.concatenate(
        [np.full(len(p.inputs), 1 / (len(usable) * len(p.inputs))) for p in usable]
    )
    centre = w @ x
    spread = np.maximum(1e-10, np.sqrt(w @ ((x - centre) ** 2)))
    z = (x - centre) / spread
    b = w @ y
    a = (
        np.linalg.solve((z.T * w) @ z + 0.01 * np.eye(x.shape[1]), (z.T * w) @ (y - b))
        / spread
    )
    return float(b - centre @ a), a


def forecast_report(train, test, external):
    names = ("ridge", "hold", "velocity")
    groups = {"all": [], "moving": []}
    for i, row in enumerate(test):
        b, a = fit(without(train, i, external))
        preds = np.column_stack(
            [row.inputs @ a + b, np.zeros(len(row.targets)), row.velocity * 0.25]
        )
        err = 1000 * np.abs(preds - row.targets[:, None])
        for name, part in [("all", err), ("moving", err[np.abs(row.velocity) > 0.10])]:
            if len(part):
                groups[name].append((len(part), part.mean(axis=0)))

    def summary(g):
        n, maes = zip(*g, strict=True)
        err = np.stack(maes)
        return {
            "people": len(n),
            "windows": sum(n),
            "mae_mm": dict(zip(names, err.mean(axis=0).tolist(), strict=True)),
            "ridge_minus_hold": paired(err[:, 0] - err[:, 1]),
            "ridge_minus_velocity": paired(err[:, 0] - err[:, 2]),
        }

    return {name: summary(g) for name, g in groups.items()}


def score(train, external):
    report = {}
    comfi_curves = comfi_forecasts = None
    for key, records, rate, strict in [
        ("comfi", train, RATE["comfi"], False),
        ("miar", external, RATE["miar"], False),
        ("miar_both_feet", external, RATE["miar"], True),
    ]:
        counts = Counter()
        curves = [shapes(x, rate, counts, strict) for x in records]
        forecasts = [windows(x, rate, strict) for x in records]
        if key == "comfi":
            comfi_curves, comfi_forecasts = curves, forecasts
        report[key] = {
            "records": len(records),
            "segments": dict(counts),
            "shape": shape_report(comfi_curves, curves, key != "comfi"),
            "forecast": forecast_report(comfi_forecasts, forecasts, key != "comfi"),
        }
    direct, _, duration = template(comfi_curves)
    bias, weights = fit(comfi_forecasts)
    return report, direct, duration, (bias, weights)


def rounded(value, precision=4):
    if isinstance(value, dict):
        return {k: rounded(v, precision) for k, v in value.items()}
    if isinstance(value, (tuple, list)):
        return [rounded(v, precision) for v in value]
    if isinstance(value, float):
        return round(value, precision)
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    args = parser.parse_args()
    result, _, _, _ = score(load(args.data, "comfi"), load(args.data, "miar"))
    print(json.dumps(rounded(result), ensure_ascii=False, allow_nan=False, indent=2))


if __name__ == "__main__":
    main()
