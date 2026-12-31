"""Rebuild the matched clocks, fits and uncertainty from private sources.

Share original isolated meal extraction, file digests and aggregate targets.
Reconstruct the grids by direct binning, read Hall with pandas, solve all
regressions with augmented SVD and resample participant scores independently.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np
import pandas as pd

if __package__:
    from . import cgm_resolution_transfer as release
    from . import sensor_sources, sensor_train
else:
    import cgm_resolution_transfer as release
    import sensor_sources
    import sensor_train

EXT = "2e3593d0e71c9afb60f6a67c2d05c55d28b56e1655bf64ea37d330c48ae5dbb8"
METHODS = ["hold", "trend", "previous", "aligned", "shared", "local"]
METRICS = ["mae", "bias", "coverage", "width", "interval_score"]


def check(x, y):
    if np.shape(x) != np.shape(y) or not np.allclose(x, y, rtol=0, atol=2e-8):
        raise ValueError("Independent clock, fit or aggregate differs from release")


def channels(t, y, slots):
    """Direct addressing on aligned five-minute clocks. t is in minutes."""
    left = np.floor(t / 5).astype(int)
    right = np.ceil(t / 5).astype(int)
    fine = np.full(slots, np.nan)
    levels = np.full(slots, np.nan)
    times = np.full(slots, np.nan)
    # A later row replaces an earlier one in each occupied bin.
    for i, j, minute, level in zip(left, right, t, y, strict=True):
        fine[i] = levels[j] = level
        times[j] = minute
    count = np.bincount(right, minlength=slots)
    coarse = (
        pd.Series(y).groupby(left // 3).median().reindex(range(slots // 3)).to_numpy()
    )
    return coarse, fine, levels, times, count


def windows(row, n):
    z = np.lib.stride_tricks.sliding_window_view(row, n)
    return z[np.isfinite(z).all(1)]


@dataclass
class Visit:
    key: str
    prior: np.ndarray
    fine: np.ndarray
    now: np.ndarray
    target: np.ndarray
    at: np.ndarray
    tight: np.ndarray

    @property
    def center(self):
        return np.nanmedian(self.prior)


def meals(path, brno):
    histories = []
    if brno:
        events, _, _ = sensor_sources.brno(
            sensor_sources.release(path), on_history=histories.append
        )
    else:
        events = list(sensor_train.duke(path, Counter(), on_history=histories.append))
    baseline = []
    selected = []
    for event, hist in zip(events, histories, strict=True):
        t, values = np.asarray(hist).T
        pre = values[t >= -15]
        if len(pre) < 2 or np.min(values) < 20 or np.max(values) > 600:
            continue
        base = np.median(pre)
        t2, change = event.signal.T
        q, f, v, clock, count = channels(
            np.r_[t, t2] + 1440, np.r_[values, base + change], 315
        )
        prior = q[:95]
        fine = f[:285]
        required = v[288 + np.array([3, 6, 9, 12, 15, 18, 21, 24])]
        if (
            not ((required >= 20) & (required <= 600)).all()
            or np.isfinite(prior).sum() < 76
            or len(windows(prior, 4)) < 32
        ):
            continue
        baseline.append(
            Visit(
                event.person,
                prior,
                fine,
                windows(required[1:7], 3),
                required[4:],
                np.arange(60, 106, 15),
                np.ones(4, bool),
            )
        )
        if np.isfinite(fine).sum() < 228 or len(windows(fine, 10)) < 96:
            continue
        at = np.arange(60, 106, 5)
        rows = 288 + at[:, None] // 5 + np.r_[np.arange(-6, 1), 3]
        valid = ((v[rows] >= 20) & (v[rows] <= 600)).all(1)
        if not valid.any():
            continue
        obs = rows[valid]
        tight = (count[obs] == 1).all(1) & (
            np.abs(clock[obs[:, -1]] - clock[obs[:, -2]] - 15) <= 1.00000001
        )
        selected.append(
            Visit(
                event.person, prior, fine, v[obs[:, :7]], v[obs[:, 7]], at[valid], tight
            )
        )
    check(len(baseline), 578 if brno else 131)
    return baseline, selected


def monitor(path):
    if sha256(path.read_bytes()).hexdigest() != release.S1:
        raise ValueError("Different S1 input")
    raw = pd.read_csv(path, compression="gzip", sep="\t", dtype=str)
    t = pd.to_datetime(raw.DisplayTime, errors="coerce")
    y = pd.to_numeric(raw.GlucoseValue, errors="coerce")
    values = y[y.between(20, 600)].groupby([raw.subjectId, t]).median()
    for key, subset in values.groupby(level=0):
        dt = subset.index.get_level_values(1)
        minutes = (dt - dt[0].normalize()).total_seconds().to_numpy() / 60
        q, f, v, clock, count = channels(
            minutes, subset.to_numpy(), int(minutes[-1] // 15 + 2) * 3
        )
        for tick in range(100, len(q) - 1):
            at = tick * 15
            if at - minutes[0] < 1500 or at + 15 > minutes[-1]:
                continue
            end = tick - 5
            prior = q[end - 95 : end]
            if np.isfinite(prior).sum() < 76:
                continue
            fine = f[(end - 95) * 3 : end * 3]
            if np.isfinite(fine).sum() < 228:
                continue
            k = tick * 3
            signal = v[k - 6 : k + 1]
            if not np.isfinite(signal).all() or not np.isfinite(v[k + 3]):
                continue
            if len(windows(prior, 4)) < 32 or len(windows(fine, 10)) < 96:
                continue
            tight = (
                (count[k - 6 : k + 1] == 1).all()
                and count[k + 3] == 1
                and abs(clock[k + 3] - clock[k] - 15) <= 1.00000001
            )
            yield Visit(
                key,
                prior,
                fine,
                signal[None],
                v[k + 3 : k + 4],
                np.array([at]),
                np.array([tight]),
            )


def design(x, center):
    step = 20 if x.shape[1] == 3 else 10
    reverse = x[:, ::-1]
    return np.clip(
        np.column_stack(
            [(reverse[:, :-1] - reverse[:, 1:]) / step, (reverse[:, 0] - center) / 40]
        ),
        -3,
        3,
    )


def solve(features, y, weight, lam, anchor):
    q = np.sqrt(weight)
    matrix = np.vstack([features * q[:, None], np.eye(len(anchor)) * np.sqrt(lam)])
    labels = np.r_[q * np.clip(y / 20, -3, 3), np.sqrt(lam) * np.asarray(anchor)]
    return np.linalg.lstsq(matrix, labels, rcond=None)[0]


def mass(cases):
    counts = Counter(case.key for case in cases)
    return np.concatenate(
        [
            np.full(len(v.at), 1 / (len(counts) * counts[v.key] * len(v.at)))
            for v in cases
        ]
    )


def pooled(cases):
    x = np.vstack([design(v.now, v.center) for v in cases])
    y = np.concatenate([v.target - v.now[:, -1] for v in cases])
    return solve(x, y, mass(cases), 0.05, np.zeros(x.shape[1])).round(10)


def local(segment, before, now, center, anchor):
    x = design(segment[:, before], center)
    y = segment[:, -1] - segment[:, now]
    return solve(x, y, np.full(len(y), 1 / len(y)), 0.10, anchor)


def predict(case, previous, shared):
    center = case.center
    old = windows(case.prior, 4)
    native = windows(case.fine, 10)
    legacy = local(old, [0, 1, 2], 2, center, previous)
    aligned = local(native, [0, 3, 6], 6, center, previous)
    updated = local(native, range(7), 6, center, shared)
    three = design(case.now[:, [0, 3, 6]], center)
    seven = design(case.now, center)
    g = case.now[:, 6]
    delta = np.stack(
        [
            np.zeros_like(g),
            (g - case.now[:, 3]) / 2,
            20 * (three @ legacy),
            20 * (three @ aligned),
            20 * (seven @ shared),
            20 * (seven @ updated),
        ],
        axis=1,
    )
    err = np.clip(delta, -60, 60) + (g - case.target)[:, None]
    scale = np.sqrt(25 + np.nanmedian(np.abs(case.prior[1:] - case.prior[:-1])) ** 2)
    return err, scale


@dataclass
class Outcome:
    key: str
    at: np.ndarray
    tight: np.ndarray
    residual: np.ndarray
    scale: float
    radius: np.ndarray | None


def apply(cases, anchors, multipliers=None):
    for v in cases:
        errors, scale = predict(v, *anchors)
        radius = None if multipliers is None else np.array(multipliers) * scale
        yield Outcome(v.key, v.at, v.tight, errors, scale, radius)


def calibrate(rows):
    w = mass(rows)
    errors = np.vstack([abs(z.residual) / z.scale for z in rows])
    values = []
    for col in errors.T:
        order = np.argsort(col)
        i = np.nonzero(np.cumsum(w[order]) >= 0.9 - 1e-13)[0][0]
        values.append(col[order[i]])
    return np.round(values, 10)


def verify_metrics(rows, expected):
    values = []
    for i, r in enumerate(rows):
        abs_err = abs(r.residual)
        over = np.maximum(0, abs_err - r.radius)
        width = np.broadcast_to(2 * r.radius, abs_err.shape)
        measurements = np.stack(
            [abs_err, r.residual, over <= 0, width, width + 20 * over], axis=2
        )
        for minute, tight, point in zip(r.at, r.tight, measurements, strict=True):
            values.append((r.key, i, minute, tight, *point.ravel()))
    columns = pd.MultiIndex.from_product([METHODS, METRICS])
    df = pd.DataFrame(values, columns=["person", "visit", "time", "strict", *columns])
    groups = {"all": df, "timing": df[df.strict]}
    if "original" in expected:
        groups["original"] = df[df.time.isin([60, 75, 90, 105])]
    for name, group in groups.items():
        tab = expected[name]
        means = (
            group.drop(columns=["time", "strict"]).groupby(["person", "visit"]).mean()
        )
        people = means.groupby(level=0).mean()
        check([len(group), len(people)], [tab["issues"], tab["people"]])
        if "meals" in tab:
            check(len(means), tab["meals"])
        check(people.mean().values, [tab["methods"][k][m] for k, m in columns])
        draws = np.random.default_rng(41813).choice(
            len(people), size=(10000, len(people))
        )
        for metric in ("mae", "interval_score"):
            for key in METHODS[:-1]:
                paired = tab["local_minus"][key][metric]
                diff = (people[("local", metric)] - people[(key, metric)]).to_numpy()
                check(diff.mean(), paired["difference"])
                check(
                    np.quantile(diff[draws].mean(1), [0.025, 0.975]), paired["interval"]
                )
                check((diff < 0).sum(), paired["improved"])
                loo = [np.delete(diff, i).mean() for i in range(len(diff))]
                check([min(loo), max(loo)], paired["delete_one"])


def verify_brno(path, params):
    legacy, observed = meals(path, True)
    check(pooled(legacy), params["previous"])
    check(pooled(observed), params["shared"])
    fold = {p: i % 6 for i, p in enumerate(sorted({v.key for v in legacy}))}
    outcomes = []
    for test in range(6):
        cal = (test + 1) % 6
        anchors = [
            pooled([v for v in rows if fold[v.key] not in (test, cal)])
            for rows in (legacy, observed)
        ]
        radii = calibrate(
            list(apply([v for v in observed if fold[v.key] == cal], anchors))
        )
        outcomes.extend(
            apply([v for v in observed if fold[v.key] == test], anchors, radii)
        )
    check(calibrate(outcomes), params["factor"])
    verify_metrics(outcomes, json.loads(release.m.DEV.read_text()))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ["brno", "hall", "duke"]:
        cli.add_argument(name, type=Path)
    args = cli.parse_args()
    params = release.frozen()
    raw = release.m.EXT.read_bytes()
    if sha256(raw).hexdigest() != EXT:
        raise ValueError("External summary changed")
    expected = json.loads(raw)
    anchors = [params["previous"], params["shared"]]
    verify_brno(args.brno, params)
    print(
        "Brno clocks, both population fits, six rotations and 90% scales agreed.",
        flush=True,
    )
    for site, visits in (
        ("duke", meals(args.duke, False)[1]),
        ("stanford", monitor(args.hall)),
    ):
        verify_metrics(apply(visits, anchors, params["factor"]), expected[site])
        print(site, "Matched counts, six arms and paired intervals agreed.", flush=True)


if __name__ == "__main__":
    main()
