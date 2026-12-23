"""Evaluate pulse clocks without fitting on the ten test nights.

See NIGHT_PULSE_LOCK.md. Only report cohort aggregates.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import defaultdict
from dataclasses import replace
from pathlib import Path

import numpy as np

if __package__:
    from . import night_pulse_data as data
    from . import night_pulse_model as m
else:
    import night_pulse_data as data
    import night_pulse_model as m

FROZEN = "fd13875c4a753761806834be3b26f0d9bf74f8f7266de1faf7676145684edcc3"
OUTPUT = data.HERE / "night_pulse_results.json"
BOOT = 10000
SEED = 74194
PAIRS = [
    ("stage", "clock"),
    ("ensemble", "clock"),
    ("stage", "sleep"),
    ("sleep", "clock"),
    ("continuous", "clock"),
    ("clock", "anchor"),
    ("draw", "ensemble"),
]
TAGS = ("sleep", "N1", "N2", "N3_4", "REM")


def paired(v):
    values = np.asarray(v, dtype=float)
    if values.ndim != 1 or not np.isfinite(values).all() or not len(values):
        raise ValueError("Need finite participant differences")
    n = len(v)
    rng = np.random.Generator(np.random.PCG64(SEED))
    ix = rng.integers(0, n, (BOOT, n))
    return {
        "mean": float(values.mean()),
        "interval": np.quantile(values[ix].mean(axis=1), [0.025, 0.975]).tolist(),
        "negative": int(np.sum(values < -1e-10)),
        "ties": int(np.sum(np.abs(values) <= 1e-10)),
    }


def draw_offsets(paths, weights):
    """Apply the linear stage readout before smoothing for all paths at once."""

    def table(i):
        return np.r_[0.0, weights[4 + 4 * i : 8 + 4 * i]]

    out = table(0)[paths]
    for i, tau in enumerate(m.LAGS, 1):
        w = table(i)
        state = np.zeros(paths.shape[1])
        for j, labels in enumerate(paths):
            state += -np.expm1(-0.5 / tau) * (w[labels] - state)
            out[j] += state
    return out * np.minimum(1, (np.arange(len(paths)) + 1) / data.ANCHOR)[:, None]


def shifted(n, shift):
    if not shift:
        return n
    # A positive shift moves the timestamp of each stage to the right.
    labels = np.roll(n.stages, shift)
    if shift > 0:
        labels[:shift] = -1
    else:
        labels[shift:] = -1
    return replace(n, stages=labels)


def loss(error):
    """Time then, for multiple independent draws, mean over paths."""
    return np.array([np.abs(error).mean(), np.abs(error - error.mean(axis=0)).mean()])


def summary(rows, pairs):
    if not rows:
        raise ValueError("No eligible nights")
    scores = {k: np.stack([r[k] for r in rows]) for k in rows[0]}
    result = {"people": len(rows)}
    for i, metric in enumerate(("mae", "centered")):
        result[metric] = {
            "bpm": {k: float(err[:, i].mean()) for k, err in scores.items()},
            "differences": {
                l + "_minus_" + r: paired(scores[l][:, i] - scores[r][:, i])
                for l, r in pairs
                if l in scores and r in scores
            },
        }
    return result


def forecast(group, weights, pop, offsets=None, shift=0, anchor=10):
    rows = []
    paired_bins = 0
    for original in group:
        n = shifted(original, shift)
        valid = n.bpm[:anchor]
        if not n.eligible or not np.isfinite(valid).any():
            continue
        level = float(np.nanmedian(valid))
        mask = n.mask
        paired_bins += int(mask.sum())
        truth = n.bpm[mask]
        occ = m.observed(n.stages)
        always = np.zeros_like(occ)
        always[:, 1] = 1

        def pred(mode, features, level=level):
            return m.predict(level, features, mode, weights[mode])

        paths = {k: pred(k, occ) for k in m.MODELS}
        paths.update(continuous=pred("sleep", always), ensemble=pred("stage", pop))
        row = {k: loss(y[mask] - truth) for k, y in paths.items()}
        row["anchor"] = loss(level - truth)
        if offsets is not None:
            base = pred("stage", np.zeros_like(occ))
            draws = base[:, None] + offsets
            np.testing.assert_allclose(
                draws.mean(axis=1), paths["ensemble"], atol=1e-11, rtol=0
            )
            row["draw"] = loss(draws[mask] - truth[:, None])
            if (row["draw"] + 1e-10 < row["ensemble"]).any():
                raise ValueError("Convexity check failed")
        rows.append(row)
    return {"paired_bins": paired_bins, **summary(rows, PAIRS)}


def contrast_scores(group, coefficients, minimum):
    grouped = defaultdict(list)
    for n in group:
        if not n.eligible:
            continue
        labels = n.stages[n.mask]
        if (labels == 0).sum() < minimum:
            continue
        counts = [int((labels > 0).sum())] + [
            int((labels == k).sum()) for k in range(1, 5)
        ]
        for k, v, count in zip(TAGS, m.gaps(n), counts, strict=True):
            if count >= minimum:
                grouped[k].append(v)
    result = {}
    for k, beta in zip(TAGS, coefficients, strict=True):
        a = np.asarray(grouped[k])
        if not len(a):
            result[k] = {"people": 0}
            continue
        estimated, zero = np.abs(a - beta), np.abs(a)
        result[k] = {
            "people": len(a),
            "bpm": paired(a),
            "offset_mae": float(estimated.mean()),
            "zero_mae": float(zero.mean()),
            "offset_minus_zero": paired(estimated - zero),
        }
    return result


def display(group, coefficients):
    rows = []
    for n in group:
        wake = n.bpm[n.mask & (n.stages == 0)]
        if not n.eligible or not len(wake):
            continue
        target = n.bpm[n.mask] - wake.mean()
        binary = m.response(n.stages, coefficients, True)
        stage = m.response(n.stages, coefficients)
        rows.append(
            {
                "zero": loss(-target),
                "binary": loss(binary[n.mask] - target),
                "stage": loss(stage[n.mask] - target),
            }
        )
    return summary(rows, [("stage", "zero"), ("binary", "zero"), ("stage", "binary")])


def frozen():
    raw = m.OUT.read_bytes()
    fit = json.loads(raw)
    if (
        hashlib.sha256(raw).hexdigest() != FROZEN
        or hashlib.sha256(m.generator.OUT.read_bytes()).hexdigest()
        != fit["generator_sha256"]
    ):
        raise ValueError("Frozen fit changed")
    return fit


def evaluate(directory, fetch=False):
    fit = frozen()
    paths = m.bank()
    pop = m.population(paths)
    w = fit["fits"]
    offsets = draw_offsets(paths, w["stage"])
    coeff = fit["contrasts"]["bpm"]
    group = data.read(directory, "test", fetch)
    return {
        "coverage": data.coverage(group),
        "draws": m.DRAWS,
        "forecast": forecast(group, w, pop, offsets),
        "one_minute": forecast(group, w, pop, anchor=2),
        "earlier": forecast(group, w, pop, shift=-1),
        "later": forecast(group, w, pop, shift=1),
        "contrast": contrast_scores(group, coeff, 1),
        "ten_bins": contrast_scores(group, coeff, 10),
        "display": display(group, coeff),
    }


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return list(map(rounded, x))
    if isinstance(x, float):
        return round(x, 8)
    return x


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = rounded(evaluate(args.directory, args.fetch))
    text = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text() != text:
            raise SystemExit("Pulse results changed")
    else:
        OUTPUT.write_text(text)
    print(result["coverage"])
    for k in ["forecast", "display"]:
        print(k)
        for v in ["mae", "centered"]:
            print(v, result[k][v]["bpm"])
        for name, item in result[k]["mae"]["differences"].items():
            print(name, item)
    print(result["contrast"]["sleep"])


if __name__ == "__main__":
    main()
