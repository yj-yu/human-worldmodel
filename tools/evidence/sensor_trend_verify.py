"""Cross-check held-out aggregates from the original sensor logs.

The de-identification, timestamp parsing and replicate medians are shared
with sensor_trend_data. Independently search the entire eligible time
interval, derive the eligibility flags and labels, solve the ridge systems
by an adjugate, run double precision torch inference and recompute all
person-level statistics without using the scoring functions.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import sensor_trend_data as data
    from . import sensor_trend_model as m
    from . import sensor_trend_transfer as transfer
else:
    import sensor_trend_data as data
    import sensor_trend_model as m
    import sensor_trend_transfer as transfer

LOCK = "b47189684fe268284a6923e0eaa26c8c73a7f834"
CALIBRATION = "ce414d381f3bc03716f9dd007fb7e3e30c4db743693279f112233030c03d43a3"
RESULT = "7f1f48def35dcdcf419b3601de0836f49b49995343e9c50b2580ad4f61a242bb"
MINUTE = 60 * 10**6


def read_frozen(path, expected):
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != expected:
        raise ValueError("Aggregate file has changed")
    file = json.loads(raw)
    if (
        file["fit"] != transfer.FIT
        or file["plan"] != m.PLAN
        or file["seed"] != 61107
        or file["draws"] != 10000
    ):
        raise ValueError("Wrong comparators")
    return file


def closest(times, lag, window):
    """Enumerate admissible candidates from left to right. Never update a tie."""
    center = times + lag * MINUTE
    lo = np.searchsorted(times, center - window * MINUTE)
    hi = np.searchsorted(times, center + window * MINUTE, side="right")
    pick = np.zeros(len(times), dtype=int)
    best = np.full(len(times), window * MINUTE + 1, dtype=np.int64)
    for step in range(int(max(hi - lo))):
        available = np.where(lo + step < hi)[0]
        ix = lo[available] + step
        distance = abs(times[ix] - center[available])
        improve = distance < best[available]
        update = available[improve]
        best[update] = distance[improve]
        pick[update] = ix[improve]
    return pick, best <= window * MINUTE


def clock(record, counts):
    """Rebuild the issue set without sliding-window functions or imputation."""
    times, g = record.t, record.glucose
    slots = np.full((len(times), 101), np.nan)
    unique = np.ones(len(times), bool)
    spacing = np.ones(len(times), bool)
    previous = None
    for j in range(101):
        ix, valid = closest(times, 15 * (j - 100), 7)
        slots[valid, j] = g[ix[valid]]
        unique &= ~(valid & record.repeated[ix])
        if j >= 96:
            diff = times[ix] - previous
            spacing &= (13 * MINUTE <= diff) & (diff <= 17 * MINUTE)
        if j >= 95:
            previous = times[ix]
    historical = np.isfinite(slots[:, :95])
    count = np.zeros(len(times), int)
    for j in range(92):
        count += (
            historical[:, j]
            & historical[:, j + 1]
            & historical[:, j + 2]
            & historical[:, j + 3]
        )
    issue = np.ones(len(times), bool)
    for key, condition in (
        ("early_slots", np.sum(historical, axis=-1) >= 76),
        ("early_runs", count >= 32),
        ("latest_slots", np.isfinite(slots[:, 95:]).all(axis=1)),
        ("recent_spacing", spacing),
    ):
        counts[key] += int(np.count_nonzero(issue & ~condition))
        issue &= condition
    counts["issued"] += int(issue.sum())
    j, has = closest(times, 15, 1)
    take = has & issue
    counts["missing_target"] += int(sum(issue & ~has))
    counts["targets"] += int(take.sum())
    target = j[take]
    return (
        slots[take],
        g[target],
        times[target] == times[take] + 15 * MINUTE,
        unique[take] & ~record.repeated[target],
        times[target] < times[0] + 14 * 24 * 60 * MINUTE,
    )


def verify_clock(site, path, flow):
    counts = Counter()
    chunks = []
    owners = []
    for log in getattr(data, site)(path, counts):
        batch = clock(log, counts)
        chunks.append(batch)
        owners.extend([log.key] * len(batch[1]))
    names, ids = np.unique(owners, return_inverse=True)
    counts["people"] = len(names)
    if dict(counts) != flow:
        raise ValueError(f"{site} issue flow differs")
    panel, original = data.read(site, path)
    if original != flow:
        raise ValueError(f"{site} replay differs")
    np.testing.assert_equal(ids, panel.person)
    for key, items in zip(
        ("past", "target", "exact", "unique", "early"),
        zip(*chunks, strict=True),
        strict=True,
    ):
        np.testing.assert_equal(np.concatenate(items), getattr(panel, key))
    return panel


def normalized(past, old):
    """Independent feature expansion and cofactor solution for three slopes."""

    def clip(x):
        return np.minimum(3, np.maximum(-3, x))

    day = past[:, :95]
    med = np.nanpercentile(day, 50, axis=1)
    difference = day[:, 1:] - day[:, :-1]
    scale = np.sqrt(25 + np.nanpercentile(abs(difference), 50, axis=1) ** 2)
    valid = np.isfinite(day[:, :-3] + day[:, 1:-2] + day[:, 2:-1] + day[:, 3:])
    x = clip(
        np.stack(
            [
                difference[:, 1:-1] / 20,
                difference[:, :-2] / 20,
                (day[:, 2:-1] - med[:, None]) / 40,
            ],
            axis=1,
        )
    )
    x = np.where(valid[:, None], x, 0.0)
    y = np.where(valid, clip(difference[:, 2:] / 20), 0.0)
    penalty = valid.sum(1) * 0.1
    g = x @ x.transpose(0, 2, 1) + np.eye(3)[None] * penalty[:, None, None]
    b = (x @ y[:, :, None])[:, :, 0]
    cof = np.stack(
        [np.cross(g[:, i], g[:, j]) for i, j in [(1, 2), (2, 0), (0, 1)]], axis=1
    )
    det = (g[:, 0] * cof[:, 0]).sum(1)
    if min(det) <= 0:
        raise ValueError("Ridge system is singular")
    now = past[:, -1]
    diffs = clip((past[:, -1:-6:-1] - past[:, -2:-7:-1]) / 20)
    z = np.column_stack([diffs[:, :2], clip((now - med) / 40)])

    def adapted(center):
        rhs = b + penalty[:, None] * np.array(center)
        slope = (cof * rhs[:, :, None]).sum(1) / det[:, None]
        return slope, clip((slope * z).sum(1))

    slope, base = adapted([0.5, 0, 0])
    _, prior = adapted(old)
    inputs = clip(
        np.column_stack(
            [diffs, z[:, 2], (now - 120) / 80, slope, base, np.log(scale / 7)]
        )
    )
    return inputs, prior, scale


def independent(past, fit):
    import torch
    from torch.nn.functional import linear

    def run(array, key):
        results = []
        for layers in fit["models"][key]:
            x = torch.as_tensor(array, dtype=torch.float64)
            for j, (weight, bias) in enumerate(layers):
                if j:
                    x = torch.tanh(x)
                x = linear(
                    x,
                    torch.tensor(weight, dtype=x.dtype),
                    torch.tensor(bias, dtype=x.dtype),
                )
            if key == "width":
                x = torch.log1p(torch.exp(x)) + 0.025
            results.append(x.reshape(-1).numpy())
        return (results[0] + results[1]) / 2

    parts = [
        normalized(past[i : i + 2048], fit["previous"])
        for i in range(0, len(past), 2048)
    ]
    x, ref, scale = (np.concatenate(values) for values in zip(*parts, strict=True))
    simple = x.copy()
    simple[:, 7:] = 0
    simple[:, 7] = 0.5
    simple[:, 10] = x[:, 0] / 2
    g = past[:, -1]
    step = {
        "hold": np.zeros(len(g)),
        "trend": (g - past[:, -2]) / 2,
        "previous": ref * 20,
        "adaptive": x[:, 10] * 20,
        "linear": (x[:, 10] + run(x, "linear")) * 20,
        "neural": (x[:, 10] + run(x, "neural")) * 20,
        "perturbed": (simple[:, 10] + run(simple, "neural")) * 20,
    }
    step["conditional"] = step["neural"]
    state = 20 * run(x, "width")
    return {
        k: (
            g + np.maximum(-60, np.minimum(60, delta)),
            (state if k == "conditional" else scale) * fit["factor"][k],
        )
        for k, delta in step.items()
    }


def check_predictions(past, fit):
    result = independent(past, fit)
    ref = m.predict(m.features(past, fit["previous"]), fit["models"]).scaled(
        fit["factor"]
    )
    max_abs = 0.0
    for k, (g, r) in result.items():
        for got, expected in [(g, ref.center[k]), (r, ref.radius[k])]:
            np.testing.assert_allclose(got, expected, atol=2e-9, rtol=0)
            max_abs = max(max_abs, float(max(abs(got - expected))))
    return result, max_abs


def partitions(p):
    yield ("all",), np.full(len(p.person), True), 1
    for key in ["exact", "unique", "early"]:
        yield (key,), getattr(p, key), 1
    for key, delta in [
        ("recent", abs(p.past[:, -1] - p.past[:, -2])),
        ("future", abs(p.target - p.past[:, -1])),
    ]:
        yield (key, "quiet"), delta <= 5, 10
        yield (key, "middle"), np.logical_and(delta < 15, delta > 5), 10
        yield (key, "rapid"), delta >= 15, 10


def same(got, want):
    np.testing.assert_allclose(got, want, atol=5.2e-9, rtol=0)


def compare(delta, row, sample):
    same(delta.mean(), row["delta"])
    same(
        np.quantile(np.sum(delta[sample], axis=1) / len(delta), [0.025, 0.975]),
        row["interval"],
    )
    if int(sum(delta < 0)) != row["lower"] or int(sum(delta == 0)) != row["tied"]:
        raise ValueError("Incomplete paired comparisons")
    loo = [np.delete(delta, i).mean() for i in range(len(delta))]
    same([min(loo), max(loo)], row["delete_one"])


def summary(p, result, expected):
    for path, mask, minimum in partitions(p):
        saved = expected
        for key in path:
            saved = saved[key]
        rows = [np.where(mask & (p.person == k))[0] for k in np.unique(p.person)]
        rows = [ix for ix in rows if len(ix) >= minimum]
        if len(rows) < 5:
            if saved is not None:
                raise ValueError("Suppressed stratum was reported")
            continue
        if saved["people"] != len(rows) or saved["targets"] != sum(map(len, rows)):
            raise ValueError("Inconsistent subset size")
        values = {}
        for k, (estimate, radius) in result.items():
            error = estimate - p.target
            lo = estimate - radius
            hi = estimate + radius
            miss = np.maximum(np.maximum(p.target - hi, lo - p.target), 0)
            values[k] = {}
            for metric, v in {
                "mae": abs(error),
                "bias": error,
                "coverage": (lo <= p.target) & (p.target <= hi),
                "width": hi - lo,
                "score": hi - lo + 20 * miss,
            }.items():
                avgs = np.array([v[ix].mean() for ix in rows])
                same(avgs.mean(), saved["metrics"][k][metric])
                values[k][metric] = avgs
        sample = np.random.Generator(np.random.PCG64(61107)).choice(
            len(rows), size=(10000, len(rows))
        )
        for ref in ("hold", "adaptive", "trend", "linear", "perturbed", "previous"):
            d = values["neural"]["mae"] - values[ref]["mae"]
            compare(d, saved["point"][ref], sample)
        for what in ("score", "coverage", "width"):
            d = values["conditional"][what] - values["neural"][what]
            compare(d, saved["conditional_minus_fixed"][what], sample)


def verify(hupa, stanford):
    import torch

    torch.set_num_threads(1)
    fit = transfer.load()
    read_frozen(m.DEV, CALIBRATION)
    result = read_frozen(m.EXT, RESULT)
    if result["sources"] != {k: data.DIGESTS[k] for k in ("hupa", "stanford")}:
        raise ValueError("Wrong source releases")
    for site, path in (("hupa", hupa), ("stanford", stanford)):
        p = verify_clock(site, path, result["observations"][site])
        y, err = check_predictions(p.past, fit)
        summary(p, y, result["sites"][site])
        print(
            f"{site}: {len(p.target)} forecasts, maximum disagreement {err:.3g} mg/dL",
            flush=True,
        )
    all_sites = [site["all"] for site in result["sites"].values()]
    tests = {
        k: max(s["point"][k]["interval"][1] for s in all_sites) < 0
        for k in ("hold", "trend", "adaptive")
    }
    if {
        "primary": tests["adaptive"],
        "point": all(tests.values()),
        "comparisons": tests,
        "band": min(s["metrics"]["conditional"]["coverage"] for s in all_sites) >= 0.88
        and max(s["conditional_minus_fixed"]["score"]["interval"][1] for s in all_sites)
        < 0,
    } != result["decisions"]:
        raise ValueError("Evaluation criteria changed")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("hupa", type=Path)
    cli.add_argument("stanford", type=Path)
    args = cli.parse_args()
    verify(args.hupa, args.stanford)


if __name__ == "__main__":
    main()
