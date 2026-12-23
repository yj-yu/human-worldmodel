"""Evaluate the frozen 15-minute ATUS destination transfer plan."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import NamedTuple

import numpy as np

if __package__:
    from . import destination_model as model
    from . import time_use_data as data
    from . import time_use_model as base
else:
    import destination_model as model
    import time_use_data as data
    import time_use_model as base

REPLICATES = 10_000
SEED = 83157


class Tables(NamedTuple):
    switch: np.ndarray
    destination: np.ndarray
    full: np.ndarray


def probabilities(m: base.Fit, adjust: model.Offsets | None = None) -> Tables:
    """Every model shares a single binary switch forecast and set of alternatives."""
    row = np.arange(data.N)
    ref = m.joint.copy()
    ref[row, :, row] = 0
    shift = (
        adjust.shifts() if adjust else np.zeros((data.N, data.BINS, data.N + 1, data.N))
    )
    r = base.distribution(ref[:, :, None, None, :] * np.exp(shift[:, None]))
    q = base.sigmoid(m.intercept[:, :, None] + m.effects[:, None, :])
    full = r * q[..., None, None]
    full[row, :, :, :, row] = 1 - q[..., None]
    return Tables(q, r, full)


class Scores(NamedTuple):
    loss: np.ndarray
    right: np.ndarray
    conditional: np.ndarray
    correct_destination: np.ndarray
    return_probability: np.ndarray


def score(g: data.Grid, previous: np.ndarray, t: Tables) -> Scores:
    i, k, a, y, _ = g
    cell = (i, k, a, previous)
    target = (*cell, y)
    # The conditional loss is defined only for changed origins. Zeros
    # elsewhere allow sums per diary without dropping empty diaries.
    observed = np.where(y != i, t.destination[target], 1)
    p_return = t.destination[(*cell, np.minimum(previous, data.N - 1))]
    return Scores(
        -np.log(t.full[target]),
        t.full.argmax(-1)[cell] == y,
        -np.log(observed),
        t.destination.argmax(-1)[cell] == y,
        np.where(previous == data.N, 0, p_return),
    )


def interval(
    deltas: np.ndarray,
    changes: np.ndarray,
    weights: np.ndarray,
    sizes: list[int],
    *,
    seed: int = SEED,
) -> list[float]:
    """Resample intact diaries, keeping year sizes and paired differences."""
    if sum(sizes) != len(weights) or any(n <= 0 for n in sizes):
        raise ValueError("Transfer year counts")
    if np.any(deltas[~changes] != 0):
        raise ValueError("Only switched rows may have conditional losses")
    num = weights * deltas.sum(axis=1)
    den = weights * changes.sum(axis=1)
    sample = np.empty(REPLICATES)
    rng = np.random.Generator(np.random.PCG64(seed))
    for begin in range(0, REPLICATES, 100):
        out = sample[begin : begin + 100]
        n = np.zeros_like(out)
        d = np.zeros_like(out)
        start = 0
        for size in sizes:
            idx = rng.integers(start, start + size, size=(len(out), size))
            n += num[idx].sum(axis=1)
            d += den[idx].sum(axis=1)
            start += size
        if (d == 0).any():
            raise ValueError("Bootstrap sample has no switches")
        out[:] = n / d
    return np.quantile(sample, [0.025, 0.975]).tolist()


def evaluate(
    models: model.Models,
    diaries: data.Diaries,
    offset: int = 0,
    *,
    sizes: list[int] | None = None,
) -> dict:
    g, prior = data.with_history(diaries, offset)
    i, k, a, y, weight = g
    w = np.broadcast_to(weight[:, None], i.shape)
    change = i != y
    known = prior != data.N
    other = data.CLASSES.index("other")
    if other != data.N - 1:
        raise ValueError("Class order")
    scores = {}
    for label, effect in (
        ("clock", None),
        ("elapsed", models.elapsed),
        ("history", models.history),
    ):
        pred = probabilities(models.clock, effect)
        scores[label] = score(g, prior, pred)
    switch = pred.switch[i, k, a]
    delta = scores["history"].conditional - scores["elapsed"].conditional

    def average(x):
        return float(np.average(x, weights=w))

    def detail(mask):
        sel = mask & change
        wt = w[sel]
        n = int(sel.sum())
        if not n:
            return {"changes": 0}

        def avg(x):
            return float(np.average(x[sel], weights=wt))

        loss = {key: avg(s.conditional) for key, s in scores.items()}
        return {
            "changes": n,
            "diaries_with_change": int(sel.any(axis=1).sum()),
            "weight_share_of_changes": float(wt.sum() / w[change].sum()),
            "nll": loss,
            "accuracy": {key: avg(s.correct_destination) for key, s in scores.items()},
            "history_minus_elapsed": loss["history"] - loss["elapsed"],
            "history_minus_clock": loss["history"] - loss["clock"],
        }

    switch_loss = average(-np.log(np.where(change, switch, 1 - switch)))
    fraction = average(change)
    main = detail(change)
    full = {}
    for label, s in scores.items():
        nll = average(s.loss)
        if abs(nll - switch_loss - fraction * main["nll"][label]) > 1e-12:
            raise ArithmeticError("Loss decomposition")
        full[label] = {"nll": nll, "accuracy": average(s.right)}
    subset = change & known
    returned = prior == y

    def return_rate(x):
        return float(np.average(x[subset], weights=w[subset]))

    result = {
        "diaries": len(weight),
        "origins": i.size,
        "offset_min": offset,
        "switch": {
            "frequency": fraction,
            "predicted": average(switch),
            "brier": average((switch - change) ** 2),
            "nll": switch_loss,
        },
        "full": full,
        "conditional": main,
        "awake_home": detail((i != 0) & (i != other)),
        "no_other_history": detail(known & (i != other) & (prior != other)),
        "known": detail(known),
        "left_censored": detail(~known),
        "return": detail(known & returned),
        "different": detail(known & ~returned),
        "return_fraction_known": {
            "observed": return_rate(returned),
            **{key: return_rate(s.return_probability) for key, s in scores.items()},
        },
        "by_origin": {label: detail(i == c) for c, label in enumerate(data.CLASSES)},
    }
    if sizes is not None:
        result["history_minus_elapsed_interval"] = interval(
            delta, change, weight, sizes
        )
    return result


def gates(main: dict, by_year: dict, shifted: dict, forward: dict) -> dict:
    """Each required check in DESTINATION_PROTOCOL.md is a strict inequality."""

    def beats_clock(result):
        return result["history_minus_clock"] < 0

    return {
        "primary_interval_below_zero": main["history_minus_elapsed_interval"][1] < 0,
        **{
            str(year): beats_clock(by_year[str(year)]["conditional"])
            for year in model.TRANSFER
        },
        "plus_7": beats_clock(shifted["conditional"]),
        "awake_home": beats_clock(main["awake_home"]),
        "forward": beats_clock(forward["conditional"]),
        "no_other_history": main["no_other_history"]["history_minus_elapsed"] < 0,
    }


def report(directory: Path, download: bool = False) -> dict:
    data.files(directory, download, (*model.TRANSFER, *data.TRAIN, data.TEST))
    models, train = model.learn(directory)
    pairs = [data.read(directory, year) for year in model.TRANSFER]
    pooled = data.Diaries(*(np.concatenate([d[i] for d, _ in pairs]) for i in range(3)))
    sizes = [r["diaries"] for _, r in pairs]
    main = evaluate(models, pooled, sizes=sizes)
    yearly = {str(r["year"]): evaluate(models, d) for d, r in pairs}
    plus_7 = evaluate(models, pooled, 7)
    diaries, summary = data.read(directory, data.TEST)
    forward = evaluate(models, diaries)
    checks = gates(main, yearly, plus_7, forward)
    return {
        "train": train,
        "test": [r for _, r in pairs] + [summary],
        "replicates": REPLICATES,
        "seed": SEED,
        "transfer": main,
        "by_year": yearly,
        "plus_7": plus_7,
        "forward": forward,
        "checks": checks,
        "enable_option": all(checks.values()),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "root", type=Path, help="External folder containing the 18 release ZIP files"
    )
    parser.add_argument(
        "--download", action="store_true", help="Retrieve missing archives from BLS"
    )
    args = parser.parse_args()
    print(
        json.dumps(
            report(args.root, args.download), indent=2, sort_keys=True, allow_nan=False
        )
    )
