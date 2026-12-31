"""Second implementation for the oxygen comparisons in EXERCISE_STEP.md.

Reuse digest-checked input tables, then independently bucket breaths,
solve with augmented QR/SVD, propagate scalar forecasts and reconstruct
the primary oxygen benchmark. Never output individual predictions.
"""

from __future__ import annotations

import argparse
import itertools
import json
from collections import Counter, defaultdict
from math import exp, fsum
from pathlib import Path

import numpy as np

if __package__:
    from . import exercise_step_data as d
    from . import exercise_step_fit as fitting
    from . import exercise_step_model as m
    from . import exercise_step_score as scoring
    from . import exercise_step_transfer as external
    from . import treadmill_gas as reference
else:
    import exercise_step_data as d
    import exercise_step_fit as fitting
    import exercise_step_model as m
    import exercise_step_score as scoring
    import exercise_step_transfer as external
    import treadmill_gas as reference


def groups_from_rows(files, bike, delay=0, duration=False):
    collected = []
    for code, raw in files:
        runs = [{}]
        last = -1
        for row in raw:
            t = float(row[0])
            if t < last:
                runs.append({})
            runs[-1].setdefault(t, row[1:])
            last = t
        for run in runs:
            out = {}
            edges = range(30, 781 if bike else int(max(run)) + 31, 30)
            last = None
            buckets = defaultdict(list)
            for t, values in run.items():
                if t > delay:
                    buckets[int(np.ceil((t - delay) / 30)) * 30].append(
                        (t, values, last)
                    )
                last = t
            for at in edges:
                part = buckets[at]
                load = (
                    75
                    if at <= 300
                    else (100, 130, 160, 190)[(at - 301) // 120]
                    if at <= 780
                    else 0
                )
                if bike and part:
                    if any(v[-1] == 2 for _, v, _ in part):
                        break
                    matched = sum(
                        v[-1] == int(at > 300) and v[-2] == load for _, v, _ in part
                    )
                    if 2 * matched < len(part):
                        break
                times = []
                values = []
                weights = []
                for t, v, prev in part:
                    sample = v[: 5 if bike else 4]
                    if any(x <= 0 or not np.isfinite(x) for x in sample):
                        continue
                    if duration and (prev is None or t - prev > 10):
                        continue
                    times.append(t)
                    values.append(sample)
                    weights.append(
                        min(t - prev, t - (at + delay - 30)) if duration else 1.0
                    )
                if len(values) < 5 or times[-1] - times[0] < 18:
                    continue
                lim = [at + delay - 30, *times, at + delay]
                if max(t - a for a, t in itertools.pairwise(lim)) > 10:
                    continue
                out[at] = np.array(
                    [
                        fsum(a * b for a, b in zip(cols, weights, strict=True))
                        / fsum(weights)
                        for cols in zip(*values, strict=True)
                    ]
                )
            collected.append((code, out))
    return collected


def bin_agreement(files, bike, offset=0, duration=False):
    rows = groups_from_rows(files, bike, offset, duration)
    main, _ = d.summarize(files, bike, offset, duration)
    for (a, x), (b, y) in zip(rows, main, strict=True):
        if a != b or x.keys() != y.keys():
            raise ValueError("disagree on eligible bins")
        if x:
            np.testing.assert_allclose(
                list(x.values()), list(y.values()), rtol=2e-13, atol=2e-13
            )
    return rows


def matrix(y, watts):
    scale = [1.0, 1.0, 30.0, 25.0, 100.0][: y.shape[2]]
    delta = [0.2, 0.2, 6.0, 4.0, 6.0][: y.shape[2]]
    x = [np.ones((len(y), 1)), y[:, 3] / scale]
    for i in range(1, 4):
        x.append((y[:, i] - y[:, i - 1]) / delta)
    if watts is not None:
        x.append(watts[:, 3:4] / 100.0)
        x.append((watts[:, 1:5] - watts[:, :4]) / 30.0)
    return np.hstack(x)


def solve(w, n=5):
    counts = Counter(w.group)
    weights = (
        np.array([1.0 / (len(counts) * counts[k]) for k in w.group])[:, None] ** 0.5
    )
    design = matrix(w.history[:, :, :n], w.power if n == 5 else None)
    diff = w.truth[:, 0, :n] - w.history[:, -1, :n]
    prior = np.sqrt(0.03) * np.eye(design.shape[1])[1:]
    return np.linalg.lstsq(
        np.vstack([design * weights, prior]),
        np.vstack([diff * weights, np.zeros((len(prior), n))]),
        rcond=None,
    )[0]


def propagate(w, beta):
    n = beta.shape[1]
    past = w.history[:, :, :n]
    result = []
    for j in range(w.steps):
        power = w.power[:, j : j + 5] if n == 5 else None
        next_y = np.maximum(0.0, past[:, -1] + matrix(past, power) @ beta)
        past = np.stack([past[:, 1], past[:, 2], past[:, 3], next_y], axis=1)
        result.append(next_y)
    return np.stack(result, axis=1)


def physics(w):
    # Recursively solve dY/dt = (steady - Y)/45, accumulating each 30 s
    # interval exactly. Use absolute watts here, not changes of power.
    values = []
    y = 0.0108 * w.power[:, 0]
    decay = exp(-2 / 3)
    for power in w.power.T:
        steady = 0.0108 * power
        values.append(steady + (y - steady) * 1.5 * (1 - decay))
        y = steady + (y - steady) * decay
    predicted = np.stack(values, axis=1)
    return predicted[:, 4:] + (w.history[:, :, 0] - predicted[:, :4]).mean(1)[:, None]


def check_score(w, proposed, ref, result, compare):
    oxygen = result["metrics"]["oxygen"]
    left, right = compare.split("-")

    def error(pred):
        samples = defaultdict(list)
        for i, key in enumerate(w.group):
            samples[key].extend(abs(pred[i] - w.truth[i, :, 0]))
        return np.array([fsum(samples[k]) / len(samples[k]) for k in sorted(samples)])

    order = error(proposed)
    baseline = error(ref)
    if len(w.group) != result["issues"] or len(order) != result["people"]:
        raise ValueError("inconsistent forecast count")
    for key, v in [(left, order), (right, baseline)]:
        np.testing.assert_allclose(
            v.mean(), oxygen["models"][key]["mae"], rtol=0, atol=5.1e-9
        )
    row = oxygen["paired"][compare]
    if int((order < baseline).sum()) != row["lower"]:
        raise ValueError("sign check")
    diff = order - baseline
    indices = np.random.default_rng(43037).choice(len(diff), size=(10000, len(diff)))
    ci = np.percentile(diff[indices].mean(axis=1), [2.5, 97.5])
    np.testing.assert_allclose(
        [diff.mean(), *ci], [row["delta"], *row["interval"]], atol=5.1e-9, rtol=0
    )


def check_cv(files):
    main = json.loads(m.CV.read_bytes())
    if main["sha256"] != external.SHA:
        raise ValueError("wrong Brno fit")
    for name, offset in (("nominal", 0), ("sensitivity", 5)):
        grouped = bin_agreement(files, True, offset)
        training = d.windows(grouped)[0]
        tasks = {"minute": d.windows(grouped, 2, (300, 420, 540, 660))[0]}
        if not offset:
            tasks.update(
                all=training,
                long=d.windows(grouped, 4, (300, 420, 540, 660))[0],
                steady=d.windows(grouped, 4, (180,))[0],
            )

        def fit(w):
            return fitting.fit(w, neural=False)

        primary, _ = scoring.evaluate_cv(
            training, tasks, fit=fit, methods=("action", "mechanical")
        )
        for kind, w in tasks.items():
            expected = np.full_like(w.truth, np.nan)
            for i in range(5):
                rows = w.group % 5 == i
                expected[rows] = propagate(
                    w.keep(rows), solve(training.keep(training.group % 5 != i))
                )
            np.testing.assert_allclose(
                expected, primary[kind]["action"], atol=1e-10, rtol=0
            )
            reference_oxygen = physics(w)
            np.testing.assert_allclose(
                reference_oxygen,
                primary[kind]["mechanical"][:, :, 0],
                atol=1e-12,
                rtol=0,
            )
            check_score(
                w,
                expected[:, :, 0],
                reference_oxygen,
                main[name]["tasks"][kind],
                "action-mechanical",
            )
            print("Brno", name, kind, "ok", len(expected), flush=True)
    bins = groups_from_rows(files, True)
    return d.windows(bins)[0]


def check_transfer(train, folder):
    doc = json.loads(m.TRANSFER.read_bytes())
    if doc["sha256"] != external.SHA:
        raise ValueError("wrong transfer parameters")
    models = external.frozen()
    joint = solve(train, 4)
    oxygen = solve(train, 1)
    for site in external.SITES:
        if site == "treadmill":
            series = d.treadmill(folder)
            old = reference.read(Path(folder) / "locomotion.zip")
            for (ka, x), (kb, y) in zip(series, old, strict=True):
                if ka != kb:
                    raise ValueError("grouping changed")
                np.testing.assert_array_equal(x[:, 0], y[:, 0])
                np.testing.assert_allclose(x[:, 1:3], y[:, 1:3] / 1000, atol=1e-13)
        else:
            series = d.redata(folder, site)
        for key, shift, weighted in (
            ("nominal", 0, False),
            ("shift", 15, False),
            ("duration", 0, True),
        ):
            bins = bin_agreement(series, False, shift, weighted)
            w = d.windows(bins, bike=False)[0]
            r = doc["studies"][site][key]
            proposed = propagate(w, joint)
            own = propagate(w, oxygen)[:, :, 0]
            np.testing.assert_allclose(
                proposed, m.rollout(w.history, 1, models, "joint"), rtol=0, atol=1e-10
            )
            np.testing.assert_allclose(
                own, m.rollout(w.history, 1, models, "own")[:, :, 0], rtol=0, atol=1e-10
            )
            check_score(w, proposed[:, :, 0], own, r, "joint-own")
            check_score(w, proposed[:, :, 0], w.history[:, -1:, 0], r, "joint-hold")
            print(site, key, "ok", len(w.group), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("transfer", type=Path)
    args = parser.parse_args()
    train = check_cv(d.brno(args.brno))
    check_transfer(train, args.transfer)


if __name__ == "__main__":
    main()
