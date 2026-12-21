"""Held-person and unseen-sequence tests for two loss functions on one model.

Only the user-specified local folder is read for measurements. The public
report contains summaries, training sums and checks, never individual rows.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_study as prior
    from . import humet_trajectory as engine
else:
    import humet_study as prior
    import humet_trajectory as engine

m, data, stat = engine.m, prior.data, prior.score
PLAN = "f2d882830691595f8bda0678fc517fb9dad2171a"
OUTPUT = Path(__file__).with_name("humet_trajectory_results.json")
SEED = 12212026
TARGETS = ("A", "B")


def fitted(episodes, counts, memory=True):
    p = episodes.weighted(counts).problem(memory)
    result = engine.fit(p)
    return ({"hourly": engine.complete(p.hourly), "trajectory": result.weights}, result)


def train_folds(a, exclude=(), memory=True):
    s = engine.collect(a, exclude)
    folds = m.held_out(np.ones(len(a)))
    params, logs = zip(*(fitted(s, c, memory) for c in folds), strict=True)
    w = {k: np.stack([t[k] for t in params]) for k in params[0]}
    np.testing.assert_allclose(
        w["hourly"], m.fit(s.hourly.weighted(folds), memory), atol=1e-10
    )
    return w, logs


def project(w, onset, memory, name, *, observed=None, clip=True):
    """Supply at most one measured correction, only after the initial issue."""
    part = data.EPISODES[name]
    y = onset
    raw = []
    if observed is not None and observed.shape != onset.shape:
        raise ValueError("First-hour measurements only")
    for h in range(part.steps):
        if h == 1 and observed is not None:
            y = observed
        row = m.predictors(m.scale(y), m.trace(part) * m.DECAY**h, memory * m.HALF**h)
        value = np.einsum("bi,bij->bj", row, w) * m.SCALE + m.CENTER
        raw.append(value)
        y = np.maximum(0, value) if clip else value
    return np.stack(raw, axis=1)


def visits(a, params, names=TARGETS, *, revise=False, clip=True):
    result = {}
    for name in names:
        ep = data.EPISODES[name]
        start, mem = m.observe(a[:, : ep.points[0]], name)
        extra = a[:, ep.points[1] - 1] if revise else None
        result[name] = {
            k: project(w, start, mem, name, observed=extra, clip=clip)
            for k, w in params.items()
        }
    return result


def compare(y, forecasts):
    delta = {k: z - y for k, z in forecasts.items()}
    return {
        "observed": y.mean(0),
        "predicted": {k: z.mean(0) for k, z in forecasts.items()},
        "mae": {k: np.abs(v).mean((0, 1)) for k, v in delta.items()},
        "hourly_mae": {k: np.abs(v).mean(0) for k, v in delta.items()},
        "bias": {k: v.mean(0) for k, v in delta.items()},
    }


def gaps(a, paths, *, clip=True, start=0, references=False):
    target = stat.target_gap(a)
    gap = {
        k: stat.forecast_gap(paths, k) if clip else paths["B"][k] - paths["A"][k]
        for k in paths["A"]
    }
    if references:
        gap.update(
            zero=np.zeros_like(target),
            mean=m.mean_held(m.held_out(np.ones(len(a))), target),
        )
    sl = slice(start, None)
    report = compare(target[:, sl], {k: v[:, sl] for k, v in gap.items()})

    def crossings(v):
        return (v[:, 0, 0] < 0) & (v[:, 2, 0] > 0)

    if start == 0:
        report["positive"] = {
            k: (v[:, :, 0] > 0).sum(0) for k, v in {"observed": target, **gap}.items()
        }
        report["negative_to_positive"] = {
            k: {
                "count": crossings(v).sum(),
                "also_observed": (crossings(v) & crossings(target)).sum(),
            }
            for k, v in {"observed": target, **gap}.items()
        }
    per_person = {
        k: np.abs(v[:, sl, 0] - target[:, sl, 0]).mean(1) for k, v in gap.items()
    }
    diff = per_person["trajectory"] - per_person["hourly"]
    report["paired"] = stat.paired(diff)
    return report, diff


def report_fits(w, logs):
    start = np.array([x.start for x in logs])
    optimized = np.array([x.end for x in logs])
    return {
        "n": len(logs),
        "unconverged": sum(not x.converged for x in logs),
        "max_slope": max(x.slope for x in logs),
        "iterations": [
            min(x.iterations for x in logs),
            max(x.iterations for x in logs),
        ],
        "radius": stat.stability(w),
        "start_mean": start.mean(),
        "optimized_mean": optimized.mean(),
    }


def episode(a, paths, name):
    return {
        **compare(
            m.truth(a, name), {k: np.maximum(v, 0) for k, v in paths[name].items()}
        ),
        "raw_negative": {k: (v < 0).sum((0, 1)) for k, v in paths[name].items()},
    }


def main_comparison(a, memory=True):
    w, logs = train_folds(a, memory=memory)
    paths = visits(a, w, data.EPISODES)
    levels, diff = gaps(a, paths, references=True)
    revised = visits(a, w, revise=True)
    unchecked = visits(a, w, clip=False)
    return {
        "training": report_fits(w, logs),
        "paired": levels,
        "unclipped": gaps(a, unchecked, clip=False)[0],
        "before_correction": gaps(a, paths, start=1)[0],
        "after_correction": gaps(a, revised, start=1)[0],
        "episodes": {k: episode(a, paths, k) for k in paths},
    }, diff


def transfer(a):
    out = {}
    counts = m.held_out(np.ones(len(a)))
    for name, other, exclude in (("A", "B", ("A",)), ("B", "A", ("B", "cycling"))):
        w, logs = train_folds(a, exclude=exclude)
        paths = visits(a, w, (name,))
        paths[name].update(
            hold=np.broadcast_to(
                m.observe(a, name)[0][:, None, :], m.truth(a, name).shape
            ),
            other=m.mean_held(counts, m.truth(a, other)),
        )
        out[name] = {
            "excluded": list(exclude),
            "training": report_fits(w, logs),
            **episode(a, paths, name),
        }
    return out


def influence(a, diff, repeats=10_000):
    n = len(a)
    ids = np.random.default_rng(SEED).integers(n, size=(repeats, n))
    ci = stat.intervals(diff[ids].mean(axis=1))
    changes = []
    training = []
    for k in range(n):
        sub = np.delete(a, k, axis=0)
        weights, logs = train_folds(sub)
        training.extend(logs)
        _, signed = gaps(sub, visits(sub, weights))
        changes.append(signed.mean())
    return {
        **stat.paired(diff),
        "fixed_interval": ci,
        "resamples": repeats,
        "seed": SEED,
        "remove_one": [min(changes), max(changes)],
        "additional_fits": len(training),
        "unconverged": sum(not f.converged for f in training),
    }


def cancellation(a, predictions):
    """Post hoc accounting of common error removed by differencing."""
    errors = {
        k: {
            key: np.maximum(path, 0) - m.truth(a, k)
            for key, path in predictions[k].items()
        }
        for k in TARGETS
    }
    rows = {}
    for key in errors["A"]:
        u, v = errors["A"][key], errors["B"][key]
        same = u * v > 0
        removed = np.where(same, 2 * np.minimum(abs(u), abs(v)), 0)
        combined = abs(u) + abs(v)
        np.testing.assert_allclose(combined - removed, abs(v - u), atol=1e-10)
        rows[key] = {
            "sum": combined.mean((0, 1)),
            "removed": removed.mean((0, 1)),
            "gap": abs(v - u).mean((0, 1)),
            "same_sign": same.sum((0, 1)),
            "hourly_removed": removed.mean(0),
        }
    return rows


def explicit(a, w, memory):
    """Recompute raw feedback errors without moments or training design."""
    loss = (w[1:] ** 2).sum()
    for name, ep in data.EPISODES.items():
        start, summary = m.observe(a, name)
        if not memory:
            summary = summary * 0
        y = m.scale(start)
        for h, t in enumerate(ep.points[1:]):
            y = (
                y @ w[1:4]
                + w[0]
                + (m.trace(ep) * m.DECAY**h) @ w[4:-3]
                + (summary * m.HALF**h) @ w[-3:]
            )
            loss += np.sum((y - m.scale(a[:, t - 1])) ** 2)
    return loss


def audit(a):
    """Verify objective, gradient, splitting and forecast clocks independently."""
    source = engine.collect(a)
    counts = np.ones(len(a))
    counts[0] = 0
    population = source.weighted(counts)
    changed = a.copy()
    changed[0] += 25.0
    rng = np.random.default_rng(5583)
    direct = gradient = pair = 0.0
    for memory in (True, False):
        p = population.problem(memory)
        for w in [p.hourly, p.hourly + rng.normal(size=p.hourly.shape) * 0.04]:
            energy, g = p.value_grad(w)
            direct = max(
                direct, abs(explicit(a[1:], engine.complete(w), memory) - 2 * energy)
            )
            for _ in range(6):
                h = rng.normal(size=w.shape)
                h = h / np.linalg.norm(h)
                eps = 1e-5
                plus = p.value_grad(w + eps * h)[0]
                minus = p.value_grad(w - eps * h)[0]
                gradient = max(
                    gradient, abs((plus - minus) / (2 * eps) - np.sum(h * g))
                )
        params, _ = fitted(source, counts, memory)
        fresh, _ = fitted(engine.collect(changed), counts, memory)
        for k, w in params.items():
            np.testing.assert_allclose(w, fresh[k], atol=1e-11, rtol=0)
            single = w[None]
            for name in TARGETS:
                ep = data.EPISODES[name]
                limited = a[:1, : ep.points[0]]
                expected = m.predict(single, *m.observe(limited, name), ep)[1]
                pred = visits(a[:1], {k: single}, names=(name,))[name][k]
                np.testing.assert_allclose(expected, pred, atol=1e-9, rtol=0)
                revised = visits(
                    a[:1, : ep.points[1]], {k: single}, names=(name,), revise=True
                )[name][k]
                np.testing.assert_allclose(
                    pred[:, 0], revised[:, 0], atol=1e-10, rtol=0
                )
            left, right = rng.normal(size=(2, 3))
            delta = right - left
            for _ in range(4):
                common = w[0] + rng.normal(size=len(w) - 4) @ w[4:]
                left = left @ w[1:4] + common
                right = right @ w[1:4] + common
                delta = delta @ w[1:4]
                pair = max(pair, np.max(abs(right - left - delta)))
    if direct > 1e-8 or gradient > 1e-6 or pair > 1e-10:
        raise ArithmeticError((direct, gradient, pair))
    return {
        "loss_within_1e-8": True,
        "gradient_within_1e-6": True,
        "shared_input_within_1e-10": True,
        "held_perturbation": True,
    }


def study(a):
    with_memory, diff = main_comparison(a)
    without, _ = main_comparison(a, False)
    population = engine.collect(a).weighted(np.ones(len(a)))
    # There are only two distinct sets of active episodes across four horizons.
    np.testing.assert_array_equal(population.xx[::2], population.xx[1::2])
    paths = visits(a, train_folds(a)[0])
    return prior.clean(
        {
            "plan": PLAN,
            "source": data.RELEASE,
            "participants": len(a),
            "previous_sha256": hashlib.sha256(prior.OUTPUT.read_bytes()).hexdigest(),
            "primary": influence(a, diff),
            "memory": with_memory,
            "no_memory": without,
            "unseen": transfer(a),
            "exploratory_cancellation": cancellation(a, paths),
            "audit": audit(a),
            "population_only": {
                "xx": [population.xx[0], population.xx[2]],
                "xy": population.xy,
                "yy": population.yy,
            },
        }
    )


def reconcile(result):
    other = json.loads(prior.OUTPUT.read_text())
    old = other["held_person"]["level"]
    for key, view in (("memory", "memory"), ("refit", "no_memory")):
        for label in ("mae", "hourly_mae", "predicted"):
            np.testing.assert_allclose(
                old[label][key],
                result[view]["paired"][label]["hourly"],
                rtol=0,
                atol=1e-7,
            )
    for view in ("memory", "no_memory"):
        np.testing.assert_allclose(
            result[view]["paired"]["observed"], old["observed"], rtol=0, atol=1e-7
        )


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("folder", type=Path)
    cmd.add_argument("--check", action="store_true")
    args = cmd.parse_args()
    result = study(data.load(args.folder))
    reconcile(result)
    if args.check:
        if result != json.loads(OUTPUT.read_text()):
            raise SystemExit("Trajectory summary differs")
    else:
        OUTPUT.write_text(prior.format_json(result) + "\n")
    for name in ("primary", "audit", "exploratory_cancellation"):
        print(name, json.dumps(result[name]))


if __name__ == "__main__":
    main()
