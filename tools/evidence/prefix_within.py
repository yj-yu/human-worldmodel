"""Test an odd contrast readout against separate forecasts of repeated meals.

Only aggregate scores leave memory. See PASSAGE_WITHIN_PROTOCOL.md for the
holdout, reused dataset, alignment and limits on inference.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import prefix_unseen as u
else:
    import prefix_unseen as u

d = u.d
PLAN = "44b278d5eee8254bc384d4f55f2d7077da42fe2f"
PREVIOUS = "b6ac29ab95b5087bc92963c7fd38d1f0e49ad3095b7d79227d9b7d53e911c4a1"
DEST = d.fit.HERE / "prefix_within.json"
SEED = 38161
READOUTS = {"direct": (0, 1, 2), "changes": (1, 2), "level": (0,)}
COMPARE = (
    ("direct", "zero"),
    ("direct", "original"),
    ("direct", "matched"),
    ("changes", "zero"),
    ("level", "zero"),
    ("direct", "changes"),
    ("original", "zero"),
    ("matched", "zero"),
)


def direct(x, y, people):
    mass = d.fit.equal_weight(people)
    gram = (x.T * mass) @ x + 0.01 * np.eye(x.shape[1])
    return np.linalg.solve(gram, (x.T * mass) @ (y / 25))


def predict(channel, first, second):
    if not (
        np.array_equal(channel.ids[first], channel.ids[second])
        and np.array_equal(channel.group[first], channel.group[second])
    ):
        raise ValueError("Pairs must share the person and the drink")
    # The paired joint model is given the same training pairs twice, once
    # per observed visit. Per-person weighting then splits each pair equally.
    idx = np.r_[first, second]
    limited = replace(
        channel,
        **{
            k: getattr(channel, k)[idx]
            for k in ("ids", "group", "grams", "start", "prefix", "outcome")
        },
    )
    start = u.predict(channel)
    a, b = np.split(u.predict(limited)["joint"], 2)
    states = u.features(channel)[:, 4:]
    x = states[second] - states[first]
    y = channel.outcome[second] - channel.outcome[first]
    ids = channel.ids[first]
    out = {
        "zero": np.zeros_like(y),
        "original": start["joint"][second] - start["joint"][first],
        "matched": b - a,
    }
    for train, test in u.folds(ids, channel.group[first]):
        for name, cols in READOUTS.items():
            values = x[:, cols]
            w = direct(values[train], y[train], ids[train])
            est = out.setdefault(name, np.full_like(y, np.nan, dtype=float))
            est[test] = 25 * (values[test] @ w)
    if not all(np.isfinite(v).all() for v in out.values()):
        raise ValueError("Check paired holdouts")
    return start, out


def decompose(error1, error2):
    one = (error1**2 + error2**2) / 2
    center = ((error1 + error2) / 2) ** 2
    gap = ((error1 - error2) / 2) ** 2
    if not np.allclose(one, center + gap, rtol=0, atol=1e-8):
        raise ArithmeticError("Paired squared error identity failed")
    return {"individual": one, "mean": center, "quarter_difference": gap}


def comparison(ids, direction, pred, outcome, terms=None):
    people, inv, count = np.unique(ids, return_inverse=True, return_counts=True)
    draws = np.random.default_rng(SEED).integers(len(count), size=(d.REPS, len(count)))

    def average(values):
        # Input arrays are pair, input device, evaluation device, horizon.
        score = np.mean([values[:, i, j] for i, j in d.VIEWS[direction]], axis=(0, 2))
        return np.bincount(inv, weights=score) / count

    def compare(delta):
        omit = (delta.sum() - delta) / (len(people) - 1)
        return {
            "delta": float(delta.mean()),
            "interval95": np.quantile(
                delta[draws].mean(axis=1), [0.025, 0.975]
            ).tolist(),
            "lower": int(np.sum(delta < 0)),
            "omit_one": [float(omit.min()), float(omit.max())],
        }

    risk, methods = {}, {}
    for k, v in pred.items():
        error = v[:, :, None, :] - outcome[:, None, :, :]
        risk[k] = average(error**2)
        mse = float(risk[k].mean())
        methods[k] = {
            "mse": mse,
            "rmse": float(np.sqrt(mse)),
            "mae": float(average(np.abs(error)).mean()),
        }
    if terms is None:
        return compare(risk["direct"] - risk["zero"])
    changes = {a + "_minus_" + b: compare(risk[a] - risk[b]) for a, b in COMPARE}
    partition = {}
    for k in ("individual", "mean", "quarter_difference"):
        r = {name: average(parts[k]) for name, parts in terms.items()}
        partition[k] = {
            "meal": float(r["meal"].mean()),
            "joint": float(r["joint"].mean()),
            "change": compare(r["joint"] - r["meal"]),
        }
    return {"loss": methods, "comparisons": changes, "decomposition": partition}


def study(path):
    raw = u.DEST.read_bytes()
    if sha256(raw).hexdigest() != PREVIOUS:
        raise ValueError("Confirm the double holdout first")
    prior = json.loads(raw)
    rows, _ = d.data(path)
    x, y = (u.Input.make(rows, j) for j in (0, 1))
    one, two = u.pairs(x.ids, x.group)
    ids, group = x.ids[one], x.group[one]
    truth = np.stack([x.outcome, y.outcome], axis=1)
    target = truth[two] - truth[one]
    a, b = predict(x, one, two)
    c, e = predict(y, one, two)
    pred = {k: np.stack([b[k], e[k]], axis=1) for k in b}
    terms = {}
    for key in ("meal", "joint"):
        errors = (
            np.stack([a[key], c[key]], axis=1)[:, :, None, :] - truth[:, None, :, :]
        )
        terms[key] = decompose(errors[one], errors[two])
    result = {where: comparison(ids, where, pred, target, terms) for where in d.VIEWS}
    if (
        len(one) != prior["pairs"]["cases"]
        or len(np.unique(ids)) != prior["pairs"]["people"]
    ):
        raise ValueError("Check paired sample")
    for key, v in result.items():
        for old, new in (("meal", "zero"), ("joint", "original")):
            if prior["pairs"][key]["models"][old] != d.h.prior.rounded(v["loss"][new]):
                raise ValueError("Check consistency with previous forecasts")

    def sensitivity(keep, m=6):
        return comparison(
            ids[keep],
            "cross",
            {k: v[keep, :, -m:] for k, v in pred.items()},
            target[keep, :, -m:],
        )

    return d.h.prior.rounded(
        {
            "protocol": PLAN,
            "previous": PREVIOUS,
            "source": prior["source"],
            "endpoints": prior["endpoints"],
            "units": prior["units"],
            "people": len(np.unique(ids)),
            "pairs": len(one),
            "penalty": 0.01,
            "seed": SEED,
            "reps": d.REPS,
            "performance": result,
            "cross_direct_minus_zero": {
                "last_three": sensitivity(np.ones(len(one), bool), 3),
                **{
                    recipe: sensitivity(group == j)
                    for j, recipe in enumerate(d.a.NAMES)
                },
            },
        }
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cgmacros", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    res = study(args.cgmacros)
    print(res["performance"]["cross"]["comparisons"]["direct_minus_zero"])
    d.fit.base.write(DEST, res, args.check)
