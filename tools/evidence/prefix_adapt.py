"""Diagnose a frozen predictor's error and test training-site corrections.

This exploratory analysis uses the matched two-device windows unchanged.
The direct models are limited to the four study drinks. No individual data,
trained parameters or residual corrections are written. See
PASSAGE_ADAPT_PROTOCOL.md for rationale and data terms.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import prefix_devices as d
else:
    import prefix_devices as d

PLAN = "0831653f18b56bf2465033e3483a71dac1fb5708"
PREVIOUS = "8981ec5ee8b42d5f74caa5096c9b514d1507e95f33bb6de1173c0af97f33db6c"
RESULTS = d.fit.HERE / "prefix_adapt.json"
PAIRS = (
    ("center_recent", "recipe"),
    ("center_endpoint", "recipe"),
    ("center_recent", "center_endpoint"),
    ("direct_level", "recipe"),
    ("direct_trend", "recipe"),
    ("direct_trend", "direct_level"),
    ("direct_trend", "center_recent"),
    ("recipe", "average"),
    ("average", "zero"),
    ("recent", "zero"),
    ("shift", "average"),
    ("shift", "recent"),
)
SEED = 38141


@dataclass(frozen=True, repr=False)
class Channel:
    ids: np.ndarray
    design: np.ndarray
    endpoint: np.ndarray
    recent: np.ndarray
    actual: np.ndarray

    @classmethod
    def make(cls, rows, pred, j):
        ids = np.array([m.person for m in rows])
        meal = np.eye(4)[[m.recipe for m in rows]]
        last = np.array([m.prefix[j, 2] for m in rows])
        before = np.array([m.history[j, -1] for m in rows])
        prev = np.array([m.prefix[j, 1] for m in rows])
        x = np.column_stack(
            (meal, (last - 110) / 25, (last - before) / 20, (last - prev) / 10)
        )
        return cls(
            ids,
            x,
            pred["endpoint"][:, j],
            pred["recent"][:, j],
            np.stack([m.change[j] for m in rows]),
        )


def fold(s, test):
    """Worker sees training targets for this channel only."""
    train = ~test
    weight = d.fit.equal_weight(s.ids[train])
    x = s.design[train]
    y = s.actual[train]
    if not np.isclose(weight.sum(), 1):
        raise ValueError("Check person weights")
    recipe = s.design[:, :4]
    totals = weight @ recipe[train]
    if (totals <= 0).any():
        raise ValueError("Every recipe requires training observations")
    by_recipe = recipe[train].T * weight / totals[:, None]
    if not np.allclose(by_recipe.sum(axis=1), 1):
        raise ValueError("Check recipe weights")

    def reference(values):
        return recipe[test] @ (by_recipe @ values)

    def direct(p):
        z = x[:, :p]
        penalty = 0.01 * np.eye(p)
        penalty[:4, :4] = 0
        w = np.linalg.solve((z.T * weight) @ z + penalty, (z.T * weight) @ (y / 25))
        # Orthogonality against the unpenalized indicators checks centering.
        if np.max(np.abs(by_recipe @ (y - 25 * (z @ w)))) > 1e-9:
            raise ValueError("Check score equations for intercepts")
        return 25 * (s.design[test, :p] @ w)

    return {
        "average": np.broadcast_to(weight @ y, (test.sum(), y.shape[1])),
        "recipe": reference(y),
        "shift": s.recent[test] + weight @ (y - s.recent[train]),
        "center_endpoint": s.endpoint[test] + reference(y - s.endpoint[train]),
        "center_recent": s.recent[test] + reference(y - s.recent[train]),
        "direct_level": direct(6),
        "direct_trend": direct(7),
    }


def predict(s):
    output = {}
    for person in np.unique(s.ids):
        test = s.ids == person
        for k, v in fold(s, test).items():
            result = output.setdefault(k, np.full_like(s.actual, np.nan, dtype=float))
            result[test] = v
    if not all(np.isfinite(v).all() for v in output.values()):
        raise ValueError("Each held-out row must be predicted")
    return output


def dissect(forecast, target, v):
    error = forecast - target
    mean = v @ error
    bias_sq = float(np.mean(mean**2))
    variance = float(np.mean(v @ ((error - mean) ** 2)))
    if abs(np.mean(v @ (error**2)) - bias_sq - variance) > 1e-8:
        raise ValueError("Mean and variance terms do not sum")
    return {
        "observed": (v @ target).tolist(),
        "predicted": (v @ forecast).tolist(),
        "squared_mean_error": bias_sq,
        "centered_error": variance,
        "mse": bias_sq + variance,
    }


def diagnostic(pred, y, ids):
    v = d.fit.equal_weight(ids)
    out = {
        name: {
            k: dissect(pred[k][:, i], y[:, j], v)
            for k in ("zero", "endpoint", "recent")
        }
        for name, ((i, j),) in list(d.VIEWS.items())[:4]
    }
    cross = {}
    for k in out["DL"]:
        cross[k] = {}
        for key in out["DL"][k]:
            cross[k][key] = np.mean(
                [out[q][k][key] for q in ("DL", "LD")], axis=0
            ).tolist()
    out["cross"] = cross
    return out


def evaluate(ids, mae, mse):
    people, inv, count = np.unique(ids, return_inverse=True, return_counts=True)
    draws = np.random.default_rng(SEED).integers(
        len(people), size=(d.REPS, len(people))
    )

    def loss(v, where):
        pooled = np.mean([v[:, x, y] for x, y in d.VIEWS[where]], axis=(0, 2))
        return np.bincount(inv, weights=pooled) / count

    def report(delta):
        return {
            "change": float(delta.mean()),
            "interval95": np.quantile(
                delta[draws].mean(axis=1), [0.025, 0.975]
            ).tolist(),
            "lower": int((delta < 0).sum()),
        }

    out = {}
    for place in d.VIEWS:
        score = {k: loss(v, place) for k, v in mse.items()}
        out[place] = {
            "models": {
                k: {
                    "mae": float(loss(mae[k], place).mean()),
                    "rmse": float(np.sqrt(s.mean())),
                    "mse": float(s.mean()),
                }
                for k, s in score.items()
            },
            "contrasts": {
                a + "_minus_" + b: report(score[a] - score[b]) for a, b in PAIRS
            },
        }
    return out


def study(path):
    raw = d.DEST.read_bytes()
    if sha256(raw).hexdigest() != PREVIOUS:
        raise ValueError("Reproduce the original matched windows first")
    prior = json.loads(raw)
    rows, counts = d.data(path)
    if counts != prior["counts"]:
        raise ValueError("The set of breakfasts changed")
    frozen = d.forecasts(rows, d.Sensor())
    first, second = (Channel.make(rows, frozen, j) for j in (0, 1))
    left, right = predict(first), predict(second)
    y = np.stack([first.actual, second.actual], axis=1)
    pred = {**frozen, **{k: np.stack([left[k], right[k]], axis=1) for k in left}}
    mae, mse, _ = d.errors(pred, y)
    result = evaluate(first.ids, mae, mse)
    for name in result:
        for k in frozen:
            if (
                d.h.prior.rounded(result[name]["models"][k])
                != prior["overall"][name]["loss"][k]
            ):
                raise ValueError("Check the reference score")
    return d.h.prior.rounded(
        {
            "protocol": PLAN,
            "source": prior["source"],
            "windows": PREVIOUS,
            "people": len(np.unique(first.ids)),
            "starts": len(first.ids),
            "endpoints": prior["endpoints"],
            "penalty": 0.01,
            "seed": SEED,
            "reps": d.REPS,
            "units": prior["units"],
            "decomposition": diagnostic(frozen, y, first.ids),
            "held_out": result,
        }
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cgmacros", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    out = study(args.cgmacros)
    print(out["held_out"]["cross"]["contrasts"]["center_recent_minus_recipe"])
    d.fit.base.write(RESULTS, out, args.check)
