"""Person-held-out test of renal artery velocity curves at repeat MRI.

Run python -m tools.evidence.renal_wave figure.jpg --check.
Only summary statistics and pooled curve coefficients are saved.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path

import numpy as np

from .renal_wave_source import GRID, HASH, pixels, require, summary, traces

REVISION = "e26f79f0b2d7400ba4b930b2383cf0a904b21dc7"
DOI = "10.1186/s12968-014-0105-x"
BASE = Path(__file__).with_suffix("")
RESULT = BASE.with_name(BASE.name + "_results.json")
FIT = BASE.with_name(BASE.name + "_fit.json")
SEED = 4316806
N_BOOT = 10000
DELAY = np.arange(-200, 101, 5)
WIDTH = 90.0


@dataclass(frozen=True)
class Data:
    time: np.ndarray
    person: np.ndarray
    side: np.ndarray
    x: np.ndarray
    y: np.ndarray
    visible: np.ndarray

    def __len__(self):
        return len(self.person)

    @property
    def n(self):
        return len(np.unique(self.person))

    def get(self, index):
        return Data(
            self.time,
            self.person[index],
            self.side[index],
            self.x[index],
            self.y[index],
            self.visible[index],
        )

    def weights(self):
        _, index, counts = np.unique(
            self.person, return_inverse=True, return_counts=True
        )
        return (1 / counts[index]) / len(counts)

    def group(self, values):
        return np.stack(
            [
                values[self.person == subject].mean(axis=0)
                for subject in np.unique(self.person)
            ]
        )


def pairs(curves, kind="cross", grid=GRID):
    require(kind in ("cross", "same", "red"), "pairing")
    out = []
    for (person, side, repeat), y in sorted(curves.items()):
        if not repeat:
            continue
        other = side if kind == "same" else 1 - side
        x = curves.get((person, other, kind == "red"))
        if x is None:
            continue
        out.append((person, side, x.sample(grid), y.sample(grid), x.visible(grid)))
    p, s, x, y, m = map(np.asarray, zip(*out, strict=True))
    return Data(grid, p, s, x, y, m)


def centered(x, side):
    average = np.stack([x[side == s].mean(axis=0) for s in range(2)])
    return average, x - average[side]


def projection(x, y, w):
    a = (w[:, None] * x * y).sum()
    b = (w[:, None] * x * x).sum()
    return float(np.clip(a / b if b > 0 else 0, 0, 1))


@dataclass(frozen=True)
class Shrink:
    source: np.ndarray
    target: np.ndarray
    weight: float
    levels: float
    shape: float
    # Per-grid means computed without interpolated predictor points.
    observed: np.ndarray
    partial: float

    def adjust(self, x, side):
        return self.target[side] + self.weight * (x - self.source[side])


def fit(train):
    """One slope per task with participant weights, no test labels."""
    require(
        np.all(np.bincount(train.side, minlength=2) > 0), "both target sides required"
    )
    sx, dx = centered(train.x, train.side)
    sy, dy = centered(train.y, train.side)
    w = train.weights()
    mx = dx.mean(axis=1, keepdims=True)
    my = dy.mean(axis=1, keepdims=True)
    v = train.visible
    # A time with no training observations uses the comparator.
    byside = []
    for side in range(2):
        use = (train.side == side)[:, None] & v
        count = use.sum(axis=0)
        byside.append(
            np.divide(
                np.where(use, train.x, 0.0).sum(axis=0),
                count,
                out=np.full(len(train.time), np.nan),
                where=count > 0,
            )
        )
    means = np.stack(byside)
    observed = np.where(v, train.x - means[train.side], 0)
    return Shrink(
        sx,
        sy,
        projection(dx, dy, w),
        projection(mx, my, w),
        projection(dx - mx, dy - my, w),
        means,
        projection(observed, dy, w),
    )


def kernel(x, z, width, rbf):
    if rbf:
        return np.exp(-0.5 * np.mean(((x[:, None] - z[None, :]) / width) ** 2, axis=-1))
    return (x @ z.T) / (x.shape[-1] * width**2)


def ridge(x, y, xt, width=WIDTH, rbf=False):
    gram = kernel(x, x, width, rbf)
    return kernel(xt, x, width, rbf) @ np.linalg.solve(gram + np.eye(len(x)), y)


def estimate(model, d, side, x, visible):
    """The held-out targets are deliberately absent from this signature."""
    before = model.source[side]
    typical = model.target[side]
    dx = d.x - model.source[d.side]
    dy = d.y - model.target[d.side]
    offset = x - before
    level = offset.mean(axis=1, keepdims=True)
    seen = model.observed[side]
    partial = np.where(visible & np.isfinite(seen), x - seen, 0.0)
    m, dm = centered(d.visible.astype(float), d.side)
    return {
        "mean": typical,
        "copy": x,
        "shrink": model.adjust(x, side),
        "full": typical + offset,
        "split": typical + model.levels * level + model.shape * (offset - level),
        "level": typical + model.levels * level,
        "shape": typical + model.shape * (offset - level),
        "linear": typical + ridge(dx, dy, offset),
        "gaussian": typical + ridge(dx, dy, offset, rbf=True),
        "mask": typical + ridge(dm, dy, visible - m[side], width=1.0),
        "visible": typical + model.partial * partial,
    }


def pulse():
    p = subprocess.check_output(
        ["node", str(BASE.with_suffix(".cjs"))], timeout=90, text=True
    )
    result = json.loads(p)
    require(
        result["ids"] == [38, 36] and result["hr"] == 70 and result["stroke"] == 72,
        "generic inputs",
    )
    return np.array(result["times"]), np.array(result["curves"])


def bank(grid, nominal):
    times, raw = nominal
    shifted = grid[None, :] - DELAY[:, None]
    require(shifted.min() >= times[0] and shifted.max() <= times[-1], "pulse coverage")
    return np.stack([np.interp(shifted, times, curve) for curve in raw], axis=1)


def calibrate(train, templates):
    # One scale for both sides at any hypothesized common ejection delay.
    a = templates[:, train.side]
    weight = train.weights()[:, None]
    b = train.y
    gain = np.maximum(
        0, (a * b * weight).sum(axis=(1, 2)) / (a * a * weight).sum(axis=(1, 2))
    )
    error = (((a * gain[:, None, None] - b) ** 2) * weight).sum(axis=(1, 2))
    zero = np.flatnonzero(DELAY == 0).item()

    def best(lo):
        return min(np.flatnonzero(DELAY >= lo), key=lambda i: (error[i], abs(DELAY[i])))

    return {
        "pulse": (zero, 1.0),
        "scaled": (zero, gain[zero]),
        "delayed": (best(0), gain[best(0)]),
        "advanced": (best(-200), gain[best(-200)]),
    }


def heldout(d, templates=None):
    predictions = {}
    knobs = []
    for person in np.unique(d.person):
        test = d.person == person
        train = d.get(~test)
        model = fit(train)
        side = d.side[test]
        pred = estimate(model, train, side, d.x[test], d.visible[test])
        params = {
            "weight": model.weight,
            "level": model.levels,
            "shape": model.shape,
            "partial": model.partial,
        }
        if templates is not None:
            for key, (i, gain) in calibrate(train, templates).items():
                pred[key] = templates[i, side] * gain
                params[key + "Delay"] = int(DELAY[i])
                params[key + "Gain"] = float(gain)
        knobs.append(params)
        for key, value in pred.items():
            if key not in predictions:
                predictions[key] = np.full_like(d.y, np.nan)
            predictions[key][test] = value
    require(
        all(np.isfinite(p).all() for p in predictions.values()), "nonfinite prediction"
    )
    bounds = {k: [min(v[k] for v in knobs), max(v[k] for v in knobs)] for k in knobs[0]}
    return predictions, bounds


def mae_by_person(d, v):
    return d.group(np.abs(v - d.y).mean(axis=1))


def mean_error(d, v):
    return float(mae_by_person(d, v).mean())


def metrics(d, predicted):
    y = d.y

    def score(z):
        delta = z - y
        return {
            "mae": mean_error(d, z),
            "shapeMAE": d.group(
                np.abs(delta - delta.mean(axis=1, keepdims=True)).mean(axis=1)
            ).mean(),
            "levelMAE": d.group(np.abs(delta.mean(axis=1))).mean(),
            "maximumMAE": d.group(np.abs(z.max(axis=1) - y.max(axis=1))).mean(),
            "peakTimeMAE": d.group(
                np.abs(d.time[z.argmax(axis=1)] - d.time[y.argmax(axis=1)])
            ).mean(),
            "peakTimeBias": d.group(
                d.time[z.argmax(axis=1)] - d.time[y.argmax(axis=1)]
            ).mean(),
            "bias": d.group(delta.mean(axis=1)).mean(),
        }

    return {k: score(z) for k, z in predicted.items()}


def contrast(d, pred):
    baseline = mae_by_person(d, pred["mean"])
    primary = mae_by_person(d, pred["shrink"])
    diff = primary - baseline
    rng = np.random.default_rng(SEED)
    values = diff[rng.integers(0, len(diff), (N_BOOT, len(diff)))].mean(axis=1)
    lo, hi = np.quantile(values, [0.025, 0.975])
    return {
        "mean": baseline.mean(),
        "shrink": primary.mean(),
        "difference": diff.mean(),
        "better": int((diff < 0).sum()),
        "interval": [lo, hi],
        "medianDifference": np.median(diff),
    }


def evaluate(d, nominal=None):
    pred, bounds = heldout(d, bank(d.time, nominal) if nominal is not None else None)
    return {
        "n": d.n,
        "pairs": len(d),
        "metrics": metrics(d, pred),
        "comparison": contrast(d, pred),
        "bounds": bounds,
    }


def refits(d):
    effects = []
    for omit in np.unique(d.person):
        subset = d.get(d.person != omit)
        p, _ = heldout(subset)
        effects.append(mean_error(subset, p["shrink"]) - mean_error(subset, p["mean"]))
    return {
        "span": [min(effects), max(effects)],
        "favorable": sum(int(e < 0) for e in effects),
    }


def swap(d):
    """Hold both volunteers out. Use only sides available in both."""
    cols = []
    for a, b in combinations(np.unique(d.person), 2):
        left = d.person == a
        right = d.person == b
        model = fit(d.get(~(left | right)))
        same = []
        wrong = []
        for side in (0, 1):
            ix = np.flatnonzero((left | right) & (d.side == side))
            if len(ix) != 2:
                continue
            y = d.y[ix]
            assert d.person[ix[0]] != d.person[ix[1]]
            z = model.adjust(d.x[ix], side)
            same.append(np.abs(z - y).mean())
            wrong.append(np.abs(z[::-1] - y).mean())
        cols.append([np.mean(same), np.mean(wrong)])
    err = np.array(cols)
    return {
        "pairs": len(err),
        "matched": err[:, 0].mean(),
        "swapped": err[:, 1].mean(),
        "difference": (err[:, 0] - err[:, 1]).mean(),
        "better": int((err[:, 0] < err[:, 1]).sum()),
    }


def canonical(x):
    if isinstance(x, dict):
        return {k: canonical(v) for k, v in x.items()}
    if isinstance(x, (list, np.ndarray)):
        return [canonical(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return float(round(x, 9))
    if isinstance(x, np.integer):
        return int(x)
    return x


def pooled(d, waves):
    model = fit(d)
    templates = bank(d.time, waves)
    params = calibrate(d, templates)
    return {
        "format": "hwm.renal-wave.fit.v1",
        "credit": "Keegan et al. 2015, Figure 3. Digitized and fitted. CC BY 4.0.",
        "source": DOI,
        "ms": d.time,
        "order": ["right", "left"],
        "unit": "mm/s",
        "input": "first opposite artery",
        "target": "second target artery",
        "sourceMean": model.source,
        "targetMean": model.target,
        "weight": model.weight,
        "level": model.levels,
        "shape": model.shape,
        "pulse": {
            key: {
                "ms": int(DELAY[i]),
                "multiplier": gain,
                "curves": templates[i] * gain,
            }
            for key, (i, gain) in params.items()
        },
    }


def run(path):
    colors = pixels(path)
    curves = traces(colors)
    d = pairs(curves)
    waves = pulse()
    require(d.n == 10 and len(d) == 19 and d.y.shape == (19, 61), "expected 19 pairs")
    answer = {
        "format": "hwm.renal-wave.results.v1",
        "doi": DOI,
        "plan": REVISION,
        "sha256": HASH,
        "seed": SEED,
        "bootstrap": N_BOOT,
        "digitization": {"55": summary(curves)},
        "cross": evaluate(d, waves),
        "same": evaluate(pairs(curves, "same")),
        "red": evaluate(pairs(curves, "red")),
        "refit": refits(d),
        "swap": swap(d),
        "robust": {},
    }
    primary = answer["cross"]["comparison"]
    primary["positive"] = bool(primary["better"] >= 8 and primary["interval"][1] < 0)
    for threshold in [35, 85]:
        tr = traces(colors, threshold)
        answer["digitization"][str(threshold)] = summary(tr)
        alt = pairs(tr)
        answer["robust"]["color" + str(threshold)] = contrast(alt, heldout(alt)[0])
    for delta in [0, 1]:
        alt = pairs(curves, grid=GRID[delta::2])
        answer["robust"]["grid" + str(delta)] = contrast(alt, heldout(alt)[0])
    return canonical(answer), canonical(pooled(d, waves))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("jpeg", type=Path)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = p.parse_args()
    result, fit_data = run(args.jpeg)
    for path, row in [(RESULT, result), (FIT, fit_data)]:
        if args.write:
            path.write_text(
                json.dumps(row, indent=2, allow_nan=False, sort_keys=True) + "\n"
            )
        else:
            require(json.loads(path.read_bytes()) == row, "stale " + path.name)
    print(result["cross"]["comparison"])
    print(result["swap"])
    print(result["refit"])
    print("Pooled weight", fit_data["weight"])


if __name__ == "__main__":
    main()
