"""Past-only forecasts and paired-device loss identities.

The last three array axes are the two *foods*, the two *devices*
(Dexcom, Libre), and eight post-breakfast times. The forecast and
evaluation devices may be the same or switched. Keep both directions.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

ALPHA = 0.22959874940561434
SEED = 20261222
METHODS = ("zero", "mean", "copy", "shrink", "averaged")


def prior(first, i, recipes):
    """Other people's first visits only. A different denominator per recipe."""
    training = np.delete(first, i, axis=0)[:, recipes]
    mu = []
    for one in training.transpose(1, 0, 2, 3):
        observed = np.isfinite(one).all(axis=(1, 2))
        if observed.sum() < 5:
            raise ValueError("Fewer than five donors for a breakfast")
        mu.append(one[observed].mean(axis=1).mean(axis=0))
    # Both history devices get an identical recipe prior.
    mean = np.stack(mu)[:, None, :]
    donors = training[np.isfinite(training).all(axis=(1, 2, 3))]
    if len(donors) < 5:
        raise ValueError("Fewer than five donors for a contrast")
    return mean, donors


def forecast(first, i, alternative):
    """Never receive the later outcomes or their time stamps."""
    if (
        alternative not in (1, 2, 3)
        or i not in range(len(first))
        or first.shape[1:] != (4, 2, 8)
    ):
        raise ValueError("Invalid breakfast request")
    recipes = [0, alternative]
    x = first[i, recipes]
    if not np.isfinite(x).all():
        raise ValueError("First pair unavailable")
    mean, donors = prior(first, i, recipes)
    mu = np.broadcast_to(mean, x.shape)
    both = np.broadcast_to(x.mean(axis=1, keepdims=True), x.shape)
    estimates = {
        "zero": np.zeros_like(x),
        "mean": mu,
        "copy": x,
        "shrink": mu + ALPHA * (x - mu),
        "averaged": mu + ALPHA * (both - mu),
    }
    return estimates, mu + ALPHA * (donors - mu)


@dataclass(frozen=True)
class Predictions:
    owner: np.ndarray
    alternative: np.ndarray
    order: np.ndarray
    forecasts: dict[str, np.ndarray]
    targets: np.ndarray
    donor_loss: np.ndarray

    def keep(self, mask):
        return Predictions(
            self.owner[mask],
            self.alternative[mask],
            self.order[mask],
            {k: v[mask] for k, v in self.forecasts.items()},
            self.targets[mask],
            self.donor_loss[mask],
        )


def difference(values):
    return values[..., 1, :, :] - values[..., 0, :, :]


def switched(values):
    return values[..., ::-1, :]


def evaluate(panel):
    rows = []
    for i, r in zip(*np.where(panel.pairs()), strict=True):
        recipes = [0, r + 1]
        values, donor = forecast(panel.first, i, r + 1)
        label = panel.later[i, recipes]
        if not np.isfinite(label).all():
            raise ValueError("Missing second encounter")
        times = panel.starts[i, recipes]
        order = times[1] > times[0]
        # Loss averaged over donors, not loss of an averaged prediction.
        wrong = np.abs(difference(donor) - switched(difference(label))).mean()
        rows.append((i, r + 1, order, values, label, wrong))
    if not rows:
        raise ValueError("No complete CGM pairs")
    owner, alt, order, out, y, other = zip(*rows, strict=True)
    return Predictions(
        np.array(owner),
        np.array(alt),
        np.stack(order),
        {k: np.stack([v[k] for v in out]) for k in METHODS},
        np.stack(y),
        np.stack(other),
    )


def per_person(owner, x):
    """Every eligible participant gets one vote regardless of pair count."""
    if not len(owner) or x.shape[0] != len(owner):
        raise ValueError("Invalid pairing")
    row = x.reshape(len(owner), -1).mean(axis=1)
    _, ids, counts = np.unique(owner, return_inverse=True, return_counts=True)
    return np.bincount(ids, weights=row) / counts


def person_errors(result, method, switch=True, contrast=True):
    pred = result.forecasts[method]
    y = result.targets
    if switch:
        y = switched(y)
    if contrast:
        pred, y = difference(pred), difference(y)
    return per_person(result.owner, np.abs(pred - y))


def interval(values):
    if len(values) < 5:
        raise ValueError("Fewer than five independent clusters")
    rng = np.random.default_rng(SEED)
    draw = rng.integers(len(values), size=(10000, len(values)))
    return np.quantile(values[draw].mean(axis=1), [0.025, 0.975])


def comparison(a, b):
    d = a - b
    return {
        "change": d.mean(),
        "limits": interval(d),
        "improved": int((d < -1e-10).sum()),
        "tied": int((np.abs(d) <= 1e-10).sum()),
        "people": len(d),
    }


def gap(result):
    return person_errors(result, "shrink") - person_errors(result, "mean")


def overlap(p, y):
    """For each time, prove both identities against direct losses."""
    if p.shape != y.shape or p.shape[-2] != 2:
        raise ValueError("Two aligned devices required")
    pd, pl = p[..., 0, :], p[..., 1, :]
    yd, yl = y[..., 0, :], y[..., 1, :]
    signed = (pd - pl) * (yd - yl)
    width = np.minimum(np.maximum(pd, pl), np.maximum(yd, yl)) - np.maximum(
        np.minimum(pd, pl), np.minimum(yd, yl)
    )
    joint = np.sign(signed) * np.maximum(width, 0)
    same = p - y
    other = p - switched(y)
    mae = (np.abs(other) - np.abs(same)).mean(axis=-2)
    mse = (other**2 - same**2).mean(axis=-2)
    if not np.allclose(joint, mae, atol=1e-9, rtol=1e-10) or not np.allclose(
        signed, mse, atol=1e-8, rtol=1e-10
    ):
        raise ArithmeticError("Sensor switch identity failed")
    return joint, signed


def diagnostic(r, method):
    p = difference(r.forecasts[method])
    y = difference(r.targets)
    mae, mse = overlap(p, y)

    def avg(x):
        return per_person(r.owner, x).mean()

    return {
        "switchCost": avg(mae),
        "positive": avg(np.maximum(mae, 0)),
        "negativeMagnitude": avg(np.maximum(-mae, 0)),
        "overlapRate": avg(np.abs(mae) > 1e-10),
        "switchMse": avg(mse),
        "predictionSpread": avg(np.abs(p[:, 0] - p[:, 1])),
    }


def disagreement(r):
    y = r.targets
    pair = difference(y)
    s = np.sign(np.round(pair.mean(axis=-1), 10))
    product = s[:, 0] * s[:, 1]

    def avg(x):
        return per_person(r.owner, x).mean()

    return {
        "meal": avg(np.abs(y[:, :, 0] - y[:, :, 1])),
        "contrast": avg(np.abs(pair[:, 0] - pair[:, 1])),
        "same": avg(product > 0),
        "opposite": avg(product < 0),
        "tie": avg(product == 0),
        "counts": {
            "same": int((product > 0).sum()),
            "opposite": int((product < 0).sum()),
            "tie": int((product == 0).sum()),
        },
    }


def primary(r):
    if len(np.unique(r.owner)) < 5:
        return {"omitted": "Fewer than five participants"}
    a = person_errors(r, "shrink")
    b = person_errors(r, "mean")
    return dict(
        pairs=len(r.owner),
        shrink=a.mean(),
        mean=b.mean(),
        zero=person_errors(r, "zero").mean(),
        **comparison(a, b),
    )


def scores(r):
    """MAE for both endpoints, with and without a device switch."""
    out = {}
    for contrast, task in [(True, "contrast"), (False, "meal")]:
        same = {k: person_errors(r, k, False, contrast) for k in METHODS}
        cross = {k: person_errors(r, k, True, contrast) for k in METHODS}
        table = {}
        for key in METHODS:
            guesses = r.forecasts[key]
            y = r.targets
            if contrast:
                guesses = difference(guesses)
                y = difference(y)
            cells = []
            for i, j in [(0, 0), (0, 1), (1, 0), (1, 1)]:
                loss = np.abs(guesses[..., i, :] - y[..., j, :])
                cells.append(per_person(r.owner, loss).mean())
            row = {
                "direction": dict(zip(("DD", "DL", "LD", "LL"), cells, strict=True)),
                "same": same[key].mean(),
                "switched": cross[key].mean(),
            }
            if key in ("copy", "shrink"):
                row["sameVsMean"] = comparison(same[key], same["mean"])
                row["switchedVsMean"] = comparison(cross[key], cross["mean"])
                row["switchedVsSame"] = comparison(cross[key], same[key])
            table[key] = row
        out[task] = table
    return out


def report(panel, early):
    r = evaluate(panel)
    main = primary(r)
    if "omitted" in main:
        return {"primary": main}
    drop = []
    for i in range(len(panel.first)):
        sub = panel.subset(np.arange(len(panel.first)) != i)
        drop.append(gap(evaluate(sub)).mean())
    main["rangeAfterOmission"] = [min(drop), max(drop)]
    rt = per_person(r.owner, r.donor_loss)
    control = comparison(person_errors(r, "shrink"), rt)
    control["donorMAE"] = rt.mean()
    order = {}
    parts = {}
    for j, tag in enumerate(("protein", "fat", "carbohydrate"), 1):
        sub = r.keep(r.alternative == j)
        parts[tag] = primary(sub)
        order[tag] = {
            "pairs": len(sub.owner),
            "alternativeLaterInEachRound": sub.order.sum(axis=0).tolist(),
        }
    complete = panel.pairs().all(axis=1)
    parts["complete"] = primary(r.keep(complete[r.owner]))
    parts["earlyBaseline"] = primary(evaluate(early))
    return {
        "primary": main,
        "scores": scores(r),
        "order": order,
        "sensitivity": parts,
        "donorControl": control,
        "secondLabels": disagreement(r),
        "switchDiagnostic": {key: diagnostic(r, key) for key in ("copy", "shrink")},
    }
