"""Fit 2022–24 ATUS transitions and evaluate 15-minute forecasts on the 2025 release."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import time_use_data as data
    from .time_use_model import SHAPE, Fit, counts, fit
else:
    import time_use_data as data
    from time_use_model import SHAPE, Fit, counts, fit


def learn(directory: Path) -> tuple[Fit, list[dict]]:
    t = np.zeros(SHAPE)
    reports = []
    for year in data.TRAIN:
        diaries, r = data.read(directory, year)
        reports.append(r)
        t += counts(data.grid(diaries))
    return fit(t), reports


def diary_interval(delta: np.ndarray, weight: np.ndarray) -> list[float]:
    """Paired diary bootstrap, preserving all origins and survey weights per draw."""
    rng = np.random.Generator(np.random.PCG64(73015))
    weighted = weight * delta.mean(axis=1)
    n = weight.size
    results = []
    for _ in range(100):
        j = rng.integers(0, n, size=(100, n))
        results.extend(weighted[j].sum(axis=1) / weight[j].sum(axis=1))
    return np.quantile(results, [0.025, 0.975]).tolist()


def evaluate(m: Fit, g: data.Grid, primary: bool) -> dict:
    current, slot, age, target, weight = g
    changed = current != target
    active = (current > 0) & (current < 6)
    w = np.broadcast_to(weight[:, None], current.shape)

    def average(x, mask=None):
        if mask is None:
            return float(np.average(x, weights=w))
        return float(np.average(x[mask], weights=w[mask]))

    def take(p, k):
        return np.take_along_axis(p, k[:, :, None], axis=-1)[:, :, 0]

    def stats(p):
        prob = take(p, target)
        loss = -np.log(prob)
        q = 1 - take(p, current)
        correct = p.argmax(axis=-1) == target
        return {
            "nll": average(loss),
            "brier": average(1 + (p * p).sum(axis=-1) - 2 * prob),
            "accuracy": average(correct),
            "mean_change": average(q),
            "change_brier": average((q - changed) ** 2),
            "nll_at_change": average(loss, changed),
            "nll_unchanged": average(loss, ~changed),
            "accuracy_at_change": average(correct, changed),
            "nll_awake_home": average(loss, active),
        }, loss

    clock, _ = stats(m.clock[slot])
    state, _ = stats(m.current[current])
    joint, base = stats(m.joint[current, slot])
    elapsed, loss = stats(m.probabilities()[current, slot, age])
    delta = loss - base
    result = {
        "clock": clock,
        "current": state,
        "joint": joint,
        "elapsed": elapsed,
        "observed_change": average(changed),
        "delta": average(delta),
        "awake_home_delta": average(delta, active),
        "changes_delta": average(delta, changed),
        "stable_delta": average(delta, ~changed),
        "by_class": {},
    }
    if primary:
        result["diary_interval"] = diary_interval(delta, weight)
    for i, label in enumerate(data.CLASSES):
        mask = current == i
        result["by_class"][label] = {
            "n": int(mask.sum()),
            "diaries": int(mask.any(axis=1).sum()),
            "share": average(mask),
            "change": average(changed, mask),
            "joint": average(base, mask),
            "elapsed": average(loss, mask),
            "delta": average(delta, mask),
        }
    return result


def report(directory: Path, download: bool = False) -> dict:
    data.files(directory, download)
    model, train = learn(directory)
    diaries, test = data.read(directory, data.TEST)
    main = evaluate(model, data.grid(diaries), True)
    shifted = evaluate(model, data.grid(diaries, 7), False)
    use_elapsed = (
        main["diary_interval"][1] < 0
        and main["awake_home_delta"] < 0
        and shifted["delta"] < 0
    )
    return {
        "train": train,
        "test": test,
        "primary": main,
        "plus_7": shifted,
        "elapsed_enabled": use_elapsed,
        "elapsed_log_odds": dict(
            zip(data.CLASSES, model.effects.tolist(), strict=True)
        ),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "root", type=Path, help="External directory for 12 ATUS ZIP archives"
    )
    parser.add_argument(
        "--download", action="store_true", help="Fetch missing public BLS archives"
    )
    args = parser.parse_args()
    print(
        json.dumps(
            report(args.root, args.download), indent=2, sort_keys=True, allow_nan=False
        )
    )
