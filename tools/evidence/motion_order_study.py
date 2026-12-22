"""Does a recurrent pulse forecast use activity timing? See MOTION_ORDER_PROTOCOL.md."""

from __future__ import annotations

import argparse
import json
import subprocess
from itertools import combinations
from pathlib import Path

import numpy as np

from human_worldmodel.learning.observer import PUBLIC_SHA256, Memory, Observer

if __package__:
    from . import arrival_train as trained
    from . import motion_order_data as m
else:
    import arrival_train as trained
    import motion_order_data as m

PLAN = "0a985e58c7d6eb81bd0c3775c732bc13368cc4f6"
OUTPUT = Path(__file__).with_name("motion_order.json")
JS = Path(__file__).with_name("motion_order_check.cjs")


def centered(x):
    return x - x.mean(axis=1, keepdims=True)


def lagged_motion(hours):
    a = hours.motion[:, :, :5]
    return np.concatenate(
        [a[:, m.HISTORY - lag : m.SPAN - lag] for lag in range(3)], axis=2
    )


def ridge_design(hours):
    return centered(lagged_motion(hours))


def fit_linear(hours):
    x = ridge_design(hours).reshape(-1, 15)
    y = centered(hours.target).reshape(-1)
    _, rows, count = np.unique(hours.person, return_inverse=True, return_counts=True)
    weight = 1 / (len(count) * m.HORIZON * count[rows])
    xtw = x.T * np.repeat(weight, m.HORIZON)
    return np.linalg.solve(xtw @ x + 0.001 * np.eye(15), xtw @ y)


def javascript(hours, paths, nets):
    hist = hours.previous
    payload = {
        "nets": None
        if nets is None
        else [{k: v.tolist() for k, v in model.items()} for model in nets],
        "rows": [
            {
                "time": int(hours.minute[i]),
                "history": np.where(np.isnan(hist[i]), None, hist[i]).tolist(),
                "motion": hours.motion[i, : m.HISTORY].tolist(),
                "food": hours.delivered[i].tolist(),
                "flags": hours.supplied[i].tolist(),
            }
            for i in range(len(hours))
        ],
        "paths": [v.tolist() for v in paths.values()],
    }
    data = subprocess.run(
        ["node", str(JS)],
        input=json.dumps(payload, allow_nan=False).encode(),
        stdout=subprocess.PIPE,
        check=True,
    ).stdout
    return np.frombuffer(data, dtype="<f8").reshape(
        len(hours), len(paths), m.HORIZON, 4
    )


def project(hours, engine):
    """Return both observation means and both half-widths in each arm."""
    paths = hours.paths()
    clock = paths["clock"]
    for key in ("reverse", "spread"):
        if not np.allclose(
            clock.sum(axis=1), paths[key].sum(axis=1), rtol=0, atol=1e-10
        ):
            raise ValueError("Different activity totals")

    return simulate(hours, engine, paths)


def simulate(hours, engine, paths):
    def step(z, i, a, y=None):
        return engine.advance(
            z,
            hours.minute + (i - m.HISTORY) * 5,
            grams=hours.delivered[:, i],
            activity=a,
            known=hours.supplied[:, i],
            observed=y,
        )

    history = Memory.blank(len(hours))
    for i in range(m.HISTORY):
        history, _ = step(history, i, hours.motion[:, i], hours.previous[:, i])
    result = {}
    for name, path in paths.items():
        z = history
        estimates = []
        for j in range(m.HORIZON):
            z, prediction = step(z, j + m.HISTORY, path[:, j])
            estimates.append(np.column_stack([prediction.mean, prediction.radius]))
        result[name] = np.stack(estimates, axis=1)
    for a, b in combinations(paths, 2):
        same = np.logical_and.accumulate((paths[a] == paths[b]).all(axis=2), axis=1)
        if not np.array_equal(result[a][same], result[b][same]):
            raise ValueError("Forecast changed before the changed action")
    return np.stack(list(result.values()), axis=1)


def score_paths(hours, brno, sessions, base, external):
    outputs = {
        k: np.full_like(hours.target, np.nan) for k in (*m.ARMS, "linear", "last")
    }
    errors = []
    for k in [7] if external else range(7):
        # Select training hours by the actual people used for the frozen GRU.
        people = {s.person for s in trained.prev.membership(sessions, k)}
        fit = brno.subset(np.isin(brno.person, list(people)))
        indices = np.ones(len(hours), bool) if external else (hours.person % 7 == k)
        test = hours.subset(indices)
        if not external and people.intersection(test.person):
            raise ValueError("Test subject in training set")
        if not len(test):
            continue
        if not len(fit):
            raise ValueError("No eligible training hours for the linear comparator")
        nets = trained.restore(sessions, base, k)
        engine = Observer(nets)
        predictions = project(test, engine)
        other = javascript(test, test.paths(), None if external else nets)
        diff = np.abs(predictions - other)
        if not np.all(diff <= 1e-6):
            raise ValueError("Inconsistent JS implementation")
        errors.append(diff.max())
        for j, name in enumerate(m.ARMS):
            outputs[name][indices] = predictions[:, j, :, 1]
        last = test.previous[:, -1, 1, None]
        outputs["last"][indices] = last
        outputs["linear"][indices] = last + ridge_design(test) @ fit_linear(fit)
    if not all(np.isfinite(y).all() for y in outputs.values()):
        raise ValueError("Invalid or unassigned prediction")
    return outputs, max(errors, default=0)


def summarize(hours, outputs, seed):
    people, idx, n = np.unique(hours.person, return_inverse=True, return_counts=True)
    result = {"people": len(people), "hours": len(hours)}
    if len(people) < 5:
        return result

    def individual(x):
        return np.bincount(idx, weights=x) / n

    sample = np.random.default_rng(seed).integers(
        len(people), size=(10000, len(people))
    )

    def paired(delta):
        low, high = np.quantile(delta[sample].mean(axis=1), [0.025, 0.975])
        return {
            "mean": delta.mean(),
            "interval": [low, high],
            "better": int((delta < -1e-9).sum()),
            "tied": int((np.abs(delta) <= 1e-9).sum()),
            "worse": int((delta > 1e-9).sum()),
        }

    shape, absolute, offset = {}, {}, {}
    metrics = {}
    for key, y in outputs.items():
        error = y - hours.target
        mse = np.mean(error**2, axis=1)
        center_mse = np.mean((centered(y) - centered(hours.target)) ** 2, axis=1)
        mean_error = error.mean(axis=1) ** 2
        if not np.allclose(mse, center_mse + mean_error, atol=1e-6, rtol=0):
            raise ValueError("Raw MSE does not decompose")
        shape[key] = individual(center_mse)
        absolute[key] = individual(mse)
        offset[key] = individual(mean_error)
        metrics[key] = {
            "centeredMSE": shape[key].mean(),
            "centeredRMSE": np.sqrt(shape[key].mean()),
            "mae": individual(np.abs(error).mean(1)).mean(),
            "rmse": np.sqrt(absolute[key].mean()),
        }
    result["errors"] = metrics
    result["centeredClockMinus"] = {
        key: paired(shape["clock"] - shape[key]) for key in shape if key != "clock"
    }
    result["clockMinusReverse"] = {
        "rawMSE": paired(absolute["clock"] - absolute["reverse"]),
        "meanErrorSquared": paired(offset["clock"] - offset["reverse"]),
        "rmsChange": np.sqrt(
            individual(
                np.mean((outputs["clock"] - outputs["reverse"]) ** 2, axis=1)
            ).mean()
        ),
    }
    return result


def evaluate(sessions, base, watch):
    if trained.describe(sessions, base) != json.loads(trained.MANIFEST.read_bytes()):
        raise ValueError("Unexpected training receipts")
    brno, counts = m.brno(sessions)
    report = {
        "plan": PLAN,
        "fits": m.stream.digest(trained.MANIFEST),
        "public": PUBLIC_SHA256,
        "HUPA": m.watch.DIGEST,
    }
    for site, (hours, eligible), seed in (
        ("brno", (brno, counts), 316),
        ("hupa", m.hupa(watch), 317),
    ):
        forecasts, error = score_paths(hours, brno, sessions, base, site == "hupa")
        q = hours.quiet
        report[site] = {
            "eligibility": eligible,
            "seed": seed,
            "armsScored": len(hours) * len(m.ARMS),
            "jsMaxAbsBelow": 1e-6 if error < 1e-6 else None,
            "all": summarize(hours, forecasts, seed),
            "quiet": summarize(
                hours.subset(q), {k: v[q] for k, v in forecasts.items()}, seed
            ),
        }
        print(site, "max absolute error JS vs Python", error, flush=True)
    return report


def rounded(z):
    if isinstance(z, dict):
        return {k: rounded(v) for k, v in z.items()}
    if isinstance(z, list):
        return list(map(rounded, z))
    if isinstance(z, float):
        return round(float(z), 8)
    return z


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
    text = json.dumps(rounded(report), indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(text)
    elif text != OUTPUT.read_text():
        raise ValueError("Aggregate timing results changed")
    print(m.stream.digest(OUTPUT))


if __name__ == "__main__":
    main()
