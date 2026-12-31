"""Reconstruct rolling cases and held-out references via a second implementation.

Shares the numerical cache and its causal envelope. Recomputes intervals,
coverage, label timing, bilateral ratios, tasks, sampling and weights.
Use QR/SVD least squares with extra observations and a separate optimizer
for logistic regression. Compare forecasts with the frozen summary.
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_archive as raw
else:
    import effort_archive as raw

HERE = Path(__file__).resolve().parent
KEYS = ("Walking", "Incline", "Backwards", "Running", "Cycling", "Stairs")
CENTER = np.array([1000, 900, 30, 20, 110])
SCALE = np.array([500, 500, 15, 6, 20])


def breath(table, start, n):
    means = []
    for t in start + 30 * np.arange(n):
        inside = (table[0] >= t) & (table[0] < t + 30)
        times = table[0, inside]
        x = table[[2, 3, 6, 5, 8]][:, inside].T
        ok = np.isfinite(x).all(axis=1) & (x.min(axis=1) > 0)
        if ok.sum() < 3 or np.ptp(times[ok]) < 12:
            return
        means.append(x[ok].mean(axis=0) * [60, 60, 1, 1, 1])
    return np.array(means)


def sensors(env, acc, t, start, cut, end, counts):
    def part(tab, a, b):
        left = tab[0].searchsorted(t + a)
        right = tab[0].searchsorted(t + b)
        return tab[2:, left:right]

    def read(a, b):
        muscle = []
        for v in part(env, a, b):
            v = v[(v >= 0) & np.isfinite(v)]
            if len(v) >= 47.5 * (b - a) and v.min() < v.max():
                muscle.append(v.mean())
            else:
                muscle.append(math.nan)
        motion = []
        block = part(acc, a, b)
        for j in range(0, 12, 3):
            v = block[j : j + 3]
            v = v[:, np.isfinite(v).all(axis=0)]
            if v.shape[1] >= 121.6 * (b - a) and (v != v[:, 0:1]).any():
                motion.append(math.sqrt(np.var(v, axis=1).sum()))
            else:
                motion.append(math.nan)
        return np.array(muscle + motion)

    before = read(start, cut)
    after = read(cut, end)
    result = []

    def pair(i):
        a, b = before[i], after[i]
        if not (a > 0 and b > 0):
            return None
        u = math.log2(b / a)
        if abs(u) > 3:
            counts["legClips" if i < 16 else "motionClips"] += 1
        return min(3, max(-3, u))

    for k in range(8):
        keep = [r for r in [pair(k), pair(k + 8)] if r is not None]
        if len(keep) < 2:
            counts["oneSided" if keep else "bothMissing"] += 1
        result.append(sum(keep) / len(keep) if keep else 0)
    for k in range(16, 20):
        m = pair(k)
        counts["sitesMissing"] += int(m is None)
        result.append(m or 0)
    return result


def cases(tables, person, order, shift, count, delay, devices):
    acc, env, gas = tables
    for signal in tables:
        if not np.all(np.diff(signal[0]) > 0) or not np.isfinite(signal[0]).all():
            raise ValueError("Disordered clock")
    seconds = acc[0]
    code = acc[1]
    allowed = (code >= 1) & (code <= 21) & (code != 10)
    jumps = np.flatnonzero(np.diff(code)) + 1
    changed = seconds[jumps]
    count["sessions"] += 1
    count["withinActive"] += np.count_nonzero(allowed[jumps - 1] & allowed[jumps])
    phase = (7 * person + 4 * order + 0.5 + shift) % 15
    first = seconds[0] + 120 + phase
    for t in np.arange(first, seconds[-1] + 1 / 128 - 120 + 1e-7, 15):
        count["candidates"] += 1
        a = t - 120
        b = t + 120
        first, last = seconds.searchsorted([a, b])
        s = seconds[first:last]
        if (
            len(s) == 0
            or max(s[0] - a, b - s[-1]) > 1.00101 / 128
            or np.max(abs(np.diff(s) * 128 - 1), initial=0) > 0.00100001
        ):
            count["clock"] += 1
            continue
        if not allowed[first:last].all():
            count["outside"] += 1
            continue
        past = breath(gas, a, 4)
        if past is None:
            count["missingHistory"] += 1
            continue
        future = breath(gas, t + 60, 2)
        if future is None:
            count["missingOutcome"] += 1
            continue
        relevant = changed[(changed > a) & (changed < b)] - t
        now = relevant[(relevant >= 0) & (relevant < 15)]
        if len(now):
            state = 0
            delay.extend(15 - now)
        elif (relevant >= 15).any():
            state = 1
        else:
            state = 2 if len(relevant) else 3
        count["eligible"] += 1
        yield (
            state,
            past,
            future,
            sensors(env, acc, t, -60, 0, 15, devices[0]),
            sensors(env, acc, t, -60, -15, 0, devices[1]),
        )


def recount(folder):
    grids = [[], []]
    counts = [Counter(), Counter()]
    delays = [[], []]
    availability = [[Counter(), Counter()] for _ in grids]
    for person in range(10):
        with raw.open_cache(folder, person + 1) as file:
            # The contract sorts full cache keys. Removing the suffix
            # first would reorder duplicate sessions like Cycling2_motion
            # and Cycling_motion, changing the phase of both recordings.
            tags = [k[:-7] for k in sorted(file.files) if k.endswith("_motion")]
            for order, tag in enumerate(tags):
                task = KEYS.index(tag.rstrip("0123456789"))
                tables = tuple(
                    file[tag + "_" + key] for key in ("motion", "envelope", "breath")
                )
                for i, dt in enumerate((0, 7.5)):
                    for row in cases(
                        tables, person, order, dt, counts[i], delays[i], availability[i]
                    ):
                        grids[i].append((person, task, *row))
    for i, rows in enumerate(grids):
        owners, task, state, past, future, current, control = map(
            np.array, zip(*rows, strict=True)
        )
        counts[i]["events"] = np.count_nonzero(state == 0)
        counts[i]["transitions"] = len(delays[i])
        counts[i]["delayQuartiles"] = np.quantile(delays[i], [0.25, 0.5, 0.75])
        counts[i]["current"], counts[i]["placebo"] = availability[i]
        grids[i] = (owners, task, state, past, future, current, control), counts[i]
    return grids


def equal(a, b, atol=5.1e-7):
    np.testing.assert_allclose(a, b, rtol=0, atol=atol)


def inputs(data):
    past = data[3]
    levels = sum(past[:, j] * 0.25 for j in range(4))
    recent = past[:, 3] - levels
    slope = (past[:, 3] - past[:, 0] + past[:, 2] - past[:, 1]) / 2
    x = np.hstack([np.clip(u / SCALE, -4, 4) for u in (levels - CENTER, recent, slope)])
    sensors = data[5]
    blocks = {"emg": sensors[:, :8], "motion": sensors[:, 8:], "fusion": sensors}
    y = (data[4] - levels[:, None]) / SCALE
    cols = {
        key: np.column_stack((np.ones(len(x)), x, v))
        for key, v in {
            **blocks,
            "history": np.empty((len(x), 0)),
            "placebo": data[6],
        }.items()
    }
    classifiers = {key: np.c_[np.ones(len(x)), abs(v)] for key, v in blocks.items()}
    classifiers["reference"] = np.ones((len(x), 1))
    return levels, cols, y.reshape(len(y), 10), classifiers


def balanced(person):
    unique, freq = np.unique(person, return_counts=True)
    counts = dict(zip(unique, freq, strict=True))
    return np.array([1 / counts[k] for k in person]) * (len(person) / len(unique))


def least_squares(x, y, w):
    z = np.sqrt(w[:, None])
    penalty = math.sqrt(8) * np.eye(x.shape[1])[1:]
    a = np.vstack((x * z, penalty))
    b = np.vstack((y * z, np.zeros((len(penalty), 10))))
    return np.linalg.lstsq(a, b, rcond=None)[0]


def likelihood(x, label, w):
    """Fit signed margins with a separate trust-region implementation."""
    from scipy.optimize import minimize
    from scipy.special import expit

    rows = np.where(label[:, None], -x, x)
    ridge = np.diag([0.0] + [1.0] * (x.shape[1] - 1))

    def fn(beta):
        return np.dot(w, np.logaddexp(0, rows @ beta)) + 0.5 * sum(beta[1:] ** 2)

    def derivative(beta):
        return (w * expit(rows @ beta)) @ rows + ridge @ beta

    def second(beta):
        eta = rows @ beta
        return rows.T @ ((w * expit(eta) * expit(-eta))[:, None] * rows) + ridge

    res = minimize(
        fn,
        np.zeros(x.shape[1]),
        jac=derivative,
        hess=second,
        method="trust-exact",
        options={"gtol": 1e-9},
    )
    # Floating point termination is possible very near the optimum.
    beta = res.x
    if np.linalg.norm(derivative(beta)) > 1e-4:
        raise ValueError("Nonstationary likelihood")
    beta = beta - np.linalg.solve(second(beta), derivative(beta))
    equal(derivative(beta), 0, 1e-8)
    return beta


def check_fit(data, main, hold):
    """Use fresh optimizer and augmented least squares for every training fold."""
    who = data[0]
    mask = np.ones(len(who), dtype=bool) if hold is None else who != hold
    w = balanced(who[mask])
    _, cols, y, d = inputs(data)
    linear = {}
    detectors = {}
    worst = 0
    for key, values in cols.items():
        beta = least_squares(values[mask], y[mask], w)
        linear[key] = beta
        if key == "placebo" and hold is None:
            continue
        equal(beta, main["coefficients"][key], 1e-9)
    for key, values in d.items():
        x = values[mask]
        event = data[2][mask] == 0
        fit = likelihood(x, event, w)
        detectors[key] = fit
        saved = np.asarray(main["detectors"][key])
        equal(fit, saved, 1e-8)
        from scipy.special import expit

        grad = x.T @ ((expit(x @ saved) - event) * w)
        grad[1:] += saved[1:]
        worst = max(worst, np.max(abs(grad)))
    if worst > 1.1e-8:
        raise ValueError("Large residual gradient")
    return linear, detectors, worst


def apply(data, fit, network):
    from scipy.special import expit

    levels, cols, _, detect = inputs(data)
    linear, detectors, _ = fit
    paths = {
        "mean": np.stack((levels, levels), axis=1),
        "last": np.repeat(data[3][:, -1:], 2, axis=1),
    }

    def convert(out):
        return levels[:, None] + out.reshape(-1, 2, 5) * SCALE

    for k, b in linear.items():
        paths[k] = convert(cols[k] @ b)
    responses = []
    for first, second in network:
        h = cols["fusion"] @ np.vstack((first["b"], first["w"]))
        responses.append(
            np.c_[np.ones(len(h)), np.tanh(h)] @ np.vstack((second["b"], second["w"]))
        )
    paths["network"] = convert(sum(responses) / 3)
    return paths, {k: expit(detect[k] @ beta) for k, beta in detectors.items()}


def macro(x, who):
    return np.array([np.average(x[who == u], axis=0) for u in np.unique(who)])


def interval(delta, row):
    size = len(delta)
    rng = np.random.default_rng(65901)
    pick = rng.choice(size, (10000, size))
    # Draw participant means rather than windows.
    estimates = delta[pick].mean(axis=1)
    equal(row["delta"], delta.mean(axis=0))
    equal(row["improved"], (delta < 0).sum(axis=0))
    equal([row["low"], row["high"]], np.percentile(estimates, [2.5, 97.5], axis=0))


def scores(data, pred, expected, mask):
    owner = data[0][mask]
    equal(len(owner), expected["n"])
    equal(len(set(owner)), expected["people"])
    losses = {}
    for rule, row in expected["methods"].items():
        values = pred[rule][mask]
        diff = np.clip(values, 1, None) - data[4][mask]
        mae = macro(abs(diff), owner)
        bias = macro(diff, owner)
        losses[rule] = mae.mean(axis=1)
        equal(row["mae"], mae.mean(axis=(0, 1)))
        equal(row["bias"], bias.mean(axis=(0, 1)))
        if "time" in row:
            equal(row["time"], mae.mean(axis=0))
            equal(row["biasByTime"], bias.mean(axis=0))
            equal(row["floored"], np.sum(values < 1, axis=(0, 1)))
    for key, value in losses.items():
        if key != "history":
            interval(value - losses["history"], expected["methods"][key]["paired"])


def alerts(data, pred, details):
    owner = data[0]
    positive = data[2] == 0
    w = balanced(owner)
    brier = {}
    for key, p in pred.items():
        row = details[key]
        brier[key] = macro((positive - p) ** 2, owner)
        equal(brier[key].mean(), row["brier"])
        equal(np.average(p, weights=w), row["average"])
        equal(np.average(positive, weights=w), row["observed"])
        equal(
            np.average(-np.log(np.where(positive, p, 1 - p)), weights=w), row["logloss"]
        )
        count = 0
        last = 0.0
        for group in row["calibration"]:
            equal(last, group["lower"])
            last = group["upper"]
            inside = (p >= group["lower"]) & ((p < last) | (last == 1))
            count += int(inside.sum())
            n = len(np.unique(owner[inside]))
            if n < 5:
                raise ValueError("Small group")
            equal(
                [n, inside.sum(), positive[inside].sum()],
                [group[k] for k in ("people", "n", "events")],
            )
            equal(w[inside].sum() / w.sum(), group["mass"])
            equal(np.average(p[inside], weights=w[inside]), group["predicted"])
            equal(np.average(positive[inside], weights=w[inside]), group["observed"])
        equal(count, len(p))
        for cut, result in zip((0.5, 0.1), row["calls"], strict=True):
            alert = p >= cut
            tn, fp, fn, tp = np.bincount(positive * 2 + alert, minlength=4)
            equal(
                [cut, tp, fp, fn, tn],
                [result[k] for k in ("cut", "tp", "fp", "fn", "tn")],
            )
            equal(fp / (len(p) / 240), result["fpPerHour"])
            if tp + fp:
                equal(tp / (tp + fp), result["pooledPrecision"])
            elif result["pooledPrecision"] is not None:
                raise ValueError("No alerts")
            equal(macro(~alert[positive], owner[positive]).mean(), result["miss"])
            equal(macro(alert[~positive], owner[~positive]).mean(), result["false"])
    for key in pred:
        if key != "reference":
            interval(brier[key] - brier["reference"], details[key]["paired"])


def inspect_grid(grid, reference, trained, offset):
    rows, audit = grid
    for key, value in reference["audit"].items():
        if key == "gridShift":
            equal(value, offset)
        elif isinstance(value, dict):
            for name, item in value.items():
                equal(item, audit[key][name])
        else:
            equal(value, audit[key])
    pred = {}
    calls = {}
    for k, (fit, network) in enumerate(trained):
        group = rows[0] == k
        a, b = apply(tuple(x[group] for x in rows), fit, network)
        for dest, values in ((pred, a), (calls, b)):
            for method, t in values.items():
                if method not in dest:
                    dest[method] = np.full((len(group), *t.shape[1:]), np.nan)
                dest[method][group] = t
    scores(rows, pred, reference["forecast"], np.ones(len(rows[0]), dtype=bool))
    for i, key in enumerate(("recent", "later", "history", "steady")):
        scores(rows, pred, reference["state"][key], rows[2] == i)
    for i, key in enumerate(KEYS):
        scores(rows, pred, reference["activity"][key], rows[1] == i)
    alerts(rows, calls, reference["detectors"])
    print(
        offset,
        "s shift verified",
        len(rows[0]),
        "windows",
        len(pred),
        "forecasts",
        len(calls),
        "detectors",
        flush=True,
    )


def check(grids, learner=None):
    from hashlib import sha256

    if __package__:
        from . import rolling_effort_model as main
    else:
        import rolling_effort_model as main
    results = json.loads((HERE / "rolling_effort_results.json").read_text())
    weights = (HERE / "rolling_effort_fit.json").read_bytes()
    if sha256(weights).hexdigest() != results["digest"]:
        raise ValueError("Weight digest")
    first = grids[0][0]
    _, _, worst = check_fit(first, json.loads(weights), None)
    trained = []
    for held in range(10):
        # Only the weights used by the main implementation are imported.
        # Aggregation, gradients and predictions above have a second path.
        fit = (
            main.train(main.d.Samples(*first), held)
            if learner is None
            else learner[held]
        )
        verified = check_fit(first, fit, held)
        worst = max(worst, verified[-1])
        trained.append((verified, fit["net"]))
    print(
        "Deployment and ten folds verified, worst detector gradient", worst, flush=True
    )
    for index, key in enumerate(("base", "shifted")):
        inspect_grid(grids[index], results[key], trained, 7.5 * index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    check(recount(parser.parse_args().folder))
