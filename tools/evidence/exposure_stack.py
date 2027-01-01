"""Learn a mixture of physically admissible fed forecasts from study errors.

One unit of influence per publication. Only the early measurements and
the clock are supplied to prediction. The training traces become small,
de-identified normal equations per group. See EXPOSURE_STACK_PLAN.md.
"""

from __future__ import annotations

import itertools
import math
from dataclasses import dataclass, replace
from functools import lru_cache

import numpy as np

from . import exposure_duration as d
from . import exposure_release as model

NAMES = ("release", "slower", "faster", "rapid", "capacity")
CENTRE = np.array([1.0, 0.0, 0.0, 0.0, 0.0])
SCALES = (1.0, 0.84, 1.16, 1.32, 1.16)
WINDOWS = (None, 0.50, 0.25, 0.125)
STRENGTH = (0.01, 0.001, 0.0001)
GRID = tuple(itertools.product(WINDOWS, STRENGTH))
CUTS = (1, 2, 4)


def modify(p, name):
    factor = SCALES[NAMES.index(name)]
    if name == "capacity":
        return replace(p, scale=p.scale / factor, slow=p.slow / factor)
    return replace(p, renal=p.renal * factor, hepatic=p.hepatic * factor)


@lru_cache(maxsize=18)
def worlds(times, events, order=3):
    if type(events) is not int or events not in (1, 5):
        raise ValueError("Unsupported schedule")
    return tuple(
        model.assemble(
            times,
            events,
            4,
            "release",
            ((k, modify(p, n), w) for k, p, w in model.w.prior("fed", order)),
        )
        for n in NAMES
    )


def weights(net, mg, history):
    support = net.plasma[:, np.searchsorted(net.clock, model.w.CLOCK)] * mg
    return model.w.update(net.weights, support, history)


def features(mg, history):
    if type(mg) not in (int, float) or not 1 <= mg <= 50:
        raise ValueError("Historical study amount")
    if not 1 <= len(history) <= 3 or any(
        type(y) not in (int, float) or not 0.001 <= y <= 5000 for y in history
    ):
        raise ValueError("Early means required")
    return np.log(np.array(history) / mg)


def view(nets, mg, history, idx):
    return np.stack(
        [(weights(a, mg, history) @ a.plasma)[idx] * mg for a in nets], axis=1
    )


def quadratics(x, y, peak):
    """Equal emphasis on curves, inverse concentration for late residuals."""
    if (
        x.shape != (len(y), len(NAMES))
        or not np.isfinite(y).all()
        or y.min() <= 0
        or peak < max(y)
    ):
        raise ValueError("Training design")
    w = 1 / (len(y) * peak * y)
    return (x.T * w) @ x, x.T @ (w * y)


@dataclass(frozen=True)
class Group:
    early: np.ndarray
    gram: np.ndarray
    rhs: np.ndarray
    # Known study scores are computed from these two fields only in cross-validation.
    design: np.ndarray
    observed: np.ndarray
    peak: float

    def record(self):
        return {
            "early": self.early.tolist(),
            "gram": self.gram.tolist(),
            "rhs": self.rhs.tolist(),
        }

    def score(self, pred):
        return {
            "normalized": float(abs(pred - self.observed).mean() / self.peak),
            "mae": float(abs(pred - self.observed).mean()),
            "log": float(abs(np.log(pred / self.observed)).mean()),
            "bias": float((pred - self.observed).mean()),
        }


def group(nets, values, mg, cut):
    history = d.inputs(values, cut)
    times = np.array([h for h in sorted(values) if 4 < h <= 24])
    if len(times) < 3:
        raise ValueError("At least three later draws")
    idx = np.searchsorted(nets[0].clock, times)
    if not np.array_equal(nets[0].clock[idx], times):
        raise ValueError("Clock mismatch")
    y = np.array([values[t] for t in times])
    peak = max(val for h, val in values.items() if 0 < h <= 24)
    x = view(nets, mg, history, idx)
    return Group(features(mg, history), *quadratics(x, y, peak), x, y, float(peak))


def simple(h, r):
    """Enumerate faces of the simplex for an exact five-way convex fit.

    On a face with positive coefficients, solve the equality constrained
    normal equations. The optimum on its boundary lies on a smaller face.
    """
    k = len(NAMES)
    if (
        h.shape != (k, k)
        or r.shape != (k,)
        or not np.isfinite(h).all()
        or not np.isfinite(r).all()
    ):
        raise ValueError("Invalid normal equations")
    criterion = np.inf
    choice = None
    for j in range(1, k + 1):
        for subset in itertools.combinations(range(k), j):
            a = list(subset)
            if j == 1:
                x = np.ones(1)
            else:
                b = np.ones((j + 1, j + 1))
                b[:j, :j] = h[np.ix_(a, a)]
                b[-1, -1] = 0
                x = np.linalg.solve(b, np.r_[r[a], 1.0])[:-1]
                if min(x) < -1e-10:
                    continue
            v = np.zeros(k)
            v[a] = np.maximum(x, 0)
            v /= v.sum()
            loss = v @ h @ v - 2 * (v @ r)
            if loss < criterion:
                criterion, choice = loss, v
    if choice is None:
        raise ArithmeticError("No finite mixture")
    return choice


def fit(records, target, window, strength):
    """Only incoming features and training normal equations are visible.

    For distant observations the data term vanishes relative to the
    penalty, so the model reverts to unmodified release. The comparator
    can adjust its scalar without any mechanistic constraint.
    """
    if not records or window not in WINDOWS or strength not in STRENGTH:
        raise ValueError("Invalid study training request")
    reference = np.array([g["early"] for g in records])
    if reference.shape != (len(records), len(target)) or not np.isfinite(target).all():
        raise ValueError("Input history mismatch")
    distance = np.mean((reference - target) ** 2, axis=1)
    mix = (
        np.ones(len(records)) if window is None else np.exp(-0.5 * distance / window**2)
    )
    mix /= len(records)
    h = np.einsum("i,ijk->jk", mix, np.asarray([g["gram"] for g in records]))
    r = np.einsum("i,ij->j", mix, np.asarray([g["rhs"] for g in records]))
    blend = simple(h + np.eye(len(NAMES)) * strength, r + CENTRE * strength)
    scale = (r[0] + strength) / (h[0, 0] + strength)
    return blend, scale, mix


def evaluate(train, test, setting):
    mix, scale, local = fit([v.record() for v in train], test.early, *setting)
    return {
        "blend": test.score(test.design @ mix),
        "scale": test.score(test.design[:, 0] * scale),
        "original": test.score(test.design[:, 0]),
        "weights": mix,
        "factor": scale,
        "mass": local.sum(),
    }


def cv(cohorts, names, options=GRID):
    """Select bandwidth and penalty using study omissions within names."""
    if len(names) < 3 or len(set(names)) != len(names):
        raise ValueError("Distinct training groups required")
    results = []
    for setting in options:
        trials = []
        for k in names:
            for cut in (2, 4):
                train = [cohorts[s][cut] for s in names if s != k]
                row = evaluate(train, cohorts[k][cut], setting)
                trials.append(row)
        out = {
            name: float(np.mean([v[name]["normalized"] for v in trials]))
            for name in ("blend", "scale", "original")
        }
        results.append({"window": setting[0], "strength": setting[1], **out})
    chosen = {
        k: min(range(len(options)), key=lambda i: results[i][k])
        for k in ("blend", "scale")
    }
    return {k: options[i] for k, i in chosen.items()}, results


def training(data, order=3):
    names = list(data)
    t = tuple(sorted({h for v, _, _ in data.values() for h in v}))
    cohorts = {}
    for name, (values, mg, repeats) in data.items():
        nets = worlds(t, repeats, order)
        cohorts[name] = {c: group(nets, values, mg, c) for c in CUTS}
    settings, grid = cv(cohorts, names)
    report = {}
    for k in names:
        rest = [name for name in names if name != k]
        current, _ = cv(cohorts, rest)
        stats = {}
        for cut in CUTS:
            a = [cohorts[s][cut] for s in rest]
            b = cohorts[k][cut]
            blend = evaluate(a, b, current["blend"])
            scale = evaluate(a, b, current["scale"])
            stats[str(cut)] = {
                **blend,
                "scale": scale["scale"],
                "factor": scale["factor"],
            }
        report[k] = {"settings": current, "errors": stats}
    record = {str(cut): {k: cohorts[k][cut].record() for k in names} for cut in CUTS}
    pooled = {
        c: {
            k: d.pooled([report[n]["errors"][c][k] for n in names])
            for k in ("original", "blend", "scale")
        }
        for c in record
    }
    return {
        "features": record,
        "settings": settings,
        "validation": report,
        "grid": grid,
        "pooled": pooled,
    }


def estimate(trained, mg, history, times, events, order=3):
    """Return time-matched concentrations, ranges and cumulative parent mass."""
    x = features(mg, history)
    rows = list(trained["features"][str(CUTS[len(history) - 1])].values())
    setting = trained["settings"]
    blend, _, neighbours = fit(rows, x, *setting["blend"])
    _, scale, _ = fit(rows, x, *setting["scale"])
    nets = worlds(times, events, order)
    idx = np.searchsorted(nets[0].clock, times)
    v = view(nets, mg, history, idx)
    out = {name: v[:, i] for i, name in enumerate(NAMES)}
    out.update(blend=v @ blend, scale=v[:, 0] * scale)
    mixed = np.concatenate(
        [pr * weights(n, mg, history) for n, pr in zip(nets, blend, strict=True)]
    )
    yi = np.vstack([n.plasma[:, idx] for n in nets])
    lo, hi = model.w.quantiles(mixed, yi)
    if not math.isclose(mixed.sum(), 1, abs_tol=1e-10) or np.min(mixed) < 0:
        raise ArithmeticError("Bad weights")
    np.testing.assert_allclose(out["blend"], mixed @ yi * mg)
    parent = mixed @ np.vstack([n.parent[:, idx] for n in nets]) * mg
    return {
        "cp": out,
        "low": lo * mg,
        "high": hi * mg,
        "weights": blend,
        "similarity": neighbours,
        "gain": scale,
        "parent": parent,
        "area": float(mixed @ np.concatenate([n.area for n in nets]) * mg),
        "residual": mg * max(n.error for n in nets),
    }
