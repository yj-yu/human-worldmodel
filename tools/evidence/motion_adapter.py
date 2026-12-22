"""MOTION_ADAPTER_PROTOCOL.md. No subject-level information is written to disk."""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

if __package__:
    from . import motion_order_study as original
else:
    import motion_order_study as original

m = original.m
frozen = original.trained
PLAN = "cf2739ca020279586f8bb89b7b0b2f3bb14d386f"
OUTPUT = Path(__file__).with_name("motion_adapter.json")
SCHEDULES = ("recorded", "delayed", "withheld")


def schedule(hours, kind):
    if kind == "recorded":
        return hours
    a = hours.motion.copy()
    flags = hours.supplied.copy()
    a[:, m.FUTURE] = 0
    if kind == "delayed":
        a[:, m.HISTORY + 2 :] = hours.motion[:, m.HISTORY : -2]
    elif kind == "withheld":
        flags[:, m.FUTURE, 1] = 0
    else:
        raise ValueError("Unexpected plan")
    return replace(hours, motion=a, supplied=flags)


def estimate(engine, hours):
    path = {"agenda": hours.motion[:, m.FUTURE]}
    z = original.simulate(hours, engine, path)[:, 0]
    return z[:, :, 1], z[:, :, 3]


def fit(hours, pulse):
    """One equally weighted objective per person, half raw, half centered."""
    if not len(hours):
        return np.zeros(15)
    residual = hours.target - pulse
    activity = original.lagged_motion(hours)
    _, idx, n = np.unique(hours.person, return_inverse=True, return_counts=True)
    share = np.repeat(0.5 / (len(n) * n[idx] * m.HORIZON), m.HORIZON)
    x = np.concatenate((activity, original.centered(activity))).reshape(-1, 15)
    y = np.concatenate((residual, original.centered(residual))).reshape(-1)
    xtw = x.T * np.tile(share, 2)
    return np.linalg.solve(xtw @ x + 0.001 * np.eye(15), xtw @ y)


def apply(engine, hours, beta):
    means = {}
    adjusted = {}
    for label in SCHEDULES:
        inputs = schedule(hours, label)
        pred, radius = estimate(engine, inputs)
        shifted = pred + original.lagged_motion(inputs) @ beta
        means[label] = np.stack((pred, radius, shifted), axis=2)
        adjusted[label] = inputs.motion[:, m.FUTURE]
    # Compare plans with the same log flags only. Withholding the log changes
    # a model feature immediately even if both motion vectors begin at zero.
    equal = (adjusted["recorded"] == adjusted["delayed"]).all(axis=2)
    identical = np.logical_and.accumulate(equal, axis=1)
    if not np.array_equal(means["recorded"][identical], means["delayed"][identical]):
        raise ValueError("Future leakage")
    return means


def brno_paths(hours, sessions, root):
    paths = {k: np.full((*hours.target.shape, 3), np.nan) for k in SCHEDULES}
    for k in range(7):
        train, cal, test = m.stream.m.split(hours.person, k)
        people = {s.person for s in frozen.prev.membership(sessions, k)}
        if not np.array_equal(np.isin(hours.person, list(people)), train):
            raise ValueError("Overlap between training, calibration and testing")
        if set(hours.person[cal]).intersection(hours.person[test]):
            raise ValueError("Overlapping calibration and test groups")
        if not test.any():
            continue
        engine = original.Observer(frozen.restore(sessions, root, k))
        subset = hours.subset(cal)
        beta = fit(subset, estimate(engine, subset)[0]) if cal.any() else np.zeros(15)
        forecasts = apply(engine, hours.subset(test), beta)
        for label, z in forecasts.items():
            paths[label][test] = z
    if any(not np.isfinite(v).all() for v in paths.values()):
        raise ValueError("Incomplete out-of-group predictions")
    return paths


def describe(sample, people, y, output):
    _, idx, n = people

    def per_person(v):
        return np.bincount(idx, weights=v.mean(1)) / n

    def contrast(gap):
        low, high = np.quantile(gap[sample].mean(axis=1), [0.025, 0.975])
        return {
            "mean": gap.mean(),
            "interval": [low, high],
            "better": int((gap < -1e-9).sum()),
            "tied": int((np.abs(gap) <= 1e-9).sum()),
            "worse": int((gap > 1e-9).sum()),
        }

    radius = output[:, :, 1]
    result = {}
    comparisons = {}
    for name, mu in (("original", output[:, :, 0]), ("corrected", output[:, :, 2])):
        error = mu - y
        mae = per_person(np.abs(error))
        mse = per_person(error**2)
        shape = per_person(original.centered(error) ** 2)
        level = per_person(error.mean(1, keepdims=True) ** 2)
        if not np.allclose(shape + level, mse, atol=1e-6, rtol=0):
            raise ValueError("Unexpected decomposition")
        comparisons[name] = {
            "mae": mae,
            "centeredMSE": shape,
            "squaredMeanError": level,
            "mse": mse,
        }
        result[name] = {
            "mae": mae.mean(),
            "rmse": np.sqrt(mse.mean()),
            "centeredRMSE": np.sqrt(shape.mean()),
            "coverage": per_person(np.abs(error) <= radius).mean(),
            "outsideFilter": per_person((mu < 35) | (mu > 220)).mean(),
        }
    result["paired"] = {
        k: contrast(comparisons["corrected"][k] - v)
        for k, v in comparisons["original"].items()
    }
    result["rmsChange"] = np.sqrt(
        per_person((output[:, :, 0] - output[:, :, 2]) ** 2).mean()
    )
    return result


def report(hours, paths, seed, site):
    old = np.logical_and.reduce([rule for _, rule in m.timing_criteria(hours.motion)])
    reference = json.loads(original.OUTPUT.read_bytes())[site]["all"]
    if (
        old.sum() != reference["hours"]
        or len(np.unique(hours.person[old])) != reference["people"]
    ):
        raise ValueError("The original subset changed")
    result = {"seed": seed}
    for group, subset in (
        ("all", np.ones(len(hours), bool)),
        ("prior", old),
        ("added", ~old),
    ):
        p = np.unique(hours.person[subset], return_inverse=True, return_counts=True)
        n = len(p[0])
        result[group] = stats = {"people": n, "hours": int(subset.sum())}
        if n < 5:
            continue
        sample = np.random.default_rng(seed).integers(n, size=(10000, n))
        for key, forecasts in paths.items():
            stats[key] = describe(sample, p, hours.target[subset], forecasts[subset])
    overlap = result["prior"]["recorded"]["original"]
    for k in ("mae", "rmse", "centeredRMSE"):
        if abs(reference["errors"]["clock"][k] - overlap[k]) > 1e-6:
            raise ValueError("Previous base scores changed")
    return result


def evaluate(sessions, base, watch):
    if frozen.describe(sessions, base) != json.loads(frozen.MANIFEST.read_bytes()):
        raise ValueError("Unexpected training receipts")
    b, _ = m.brno(sessions, broad=True)
    paths = brno_paths(b, sessions, base)
    local = report(b, paths, 318, "brno")
    beta = fit(b, paths["recorded"][:, :, 0])
    external, _ = m.hupa(watch, broad=True)
    other = apply(original.Observer.public(), external, beta)
    return {
        "plan": PLAN,
        "timingReport": m.stream.digest(original.OUTPUT),
        "brno": local,
        "hupa": report(external, other, 319, "hupa"),
    }


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("brno", type=Path)
    cmd.add_argument("fits", type=Path)
    cmd.add_argument("hupa", type=Path)
    mode = cmd.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = cmd.parse_args()
    sessions, _ = m.stream.load(args.brno)
    report = evaluate(sessions, args.fits, args.hupa)
    text = json.dumps(original.rounded(report), indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(text)
    elif text != OUTPUT.read_text():
        raise ValueError("Aggregate adapter results changed")
    print(m.stream.digest(OUTPUT))


if __name__ == "__main__":
    main()
