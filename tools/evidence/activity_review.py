"""Second calculation of the 60-minute scale fit and two external tests.

No imports from activity_*.py. Rebuild from raw files with calendar
resampling, sliding windows, full-precision GRU equations, least squares
with an augmented design, and NumPy's weighted empirical quantile.
See ACTIVITY.md for input licenses, transformations and scope.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd

if __package__:
    from . import rollout_review as reference
else:
    import rollout_review as reference


def read(name):
    return json.loads((reference.HERE / name).read_text())


def windows(frame, grid):
    """Work in complete 4-hour slabs, beginning on a calendar grid."""
    t = frame.hr.dropna().index
    if len(t) == 0:
        return None
    idx = pd.date_range(t.min().ceil(grid), t.max(), freq="5min")
    if len(idx) < 48:
        return None
    df = frame.reindex(idx)
    starts = (idx[:-47].minute % (30 if grid == "30min" else 5)) == 0

    def tile(column):
        return np.lib.stride_tricks.sliding_window_view(column.to_numpy(), 48)[starts]

    h = tile(df.hr)
    s = tile(df.steps)
    a = tile(df.seconds)
    time = idx[:-47][starts]
    sel = (~np.isnan(h[:, 23])) & ((~np.isnan(h[:, :24])).sum(1) >= 18)
    for j in (29, 35, 47):
        sel &= np.isfinite(s[:, j]) & np.isfinite(h[:, j])
    if not sel.any():
        return None
    origin = time[sel] + pd.Timedelta(minutes=120)
    return (
        h[sel, :24],
        (origin.hour * 60 + origin.minute).to_numpy(),
        h[sel, 35],
        s[sel, 35],
        s[sel, :24],
        a[sel, :24],
    )


def mmash(path):
    out = []
    with ZipFile(path) as z:
        folders = sorted(
            n.removesuffix("RR.csv")
            for n in z.namelist()
            if n.startswith("DataPaper/user_") and n.endswith("/RR.csv")
        )
        for root in folders:

            def stream(path, field):
                with z.open(path) as f:
                    x = pd.read_csv(f, usecols=["day", "time", field])
                # Use the source's transition between day labels, including
                # month changes, independently of backward clock jumps.
                day = (x.day != x.day.iloc[0]).astype(int)
                offset = np.where(day == 0, "2000-01-01 ", "2000-01-02 ")
                values = x[field].astype(float)
                values.index = pd.to_datetime(
                    offset + x.time, format="%Y-%m-%d %H:%M:%S"
                )
                if not values.index.is_monotonic_increasing:
                    raise ValueError("ambiguous day")
                return values

            rr = stream(root + "RR.csv", "ibi_s")
            step = stream(root + "Actigraph.csv", "Steps")
            if not step.index.is_unique:
                raise ValueError("repeated wrist timestamps")
            hr = 60 / rr
            hr.index += pd.Timedelta(seconds=3)
            signal = hr[hr.between(35, 220)].resample("5min")
            motion = step[step >= 0].resample("5min")
            count = motion.count()
            table = pd.DataFrame(
                {
                    "hr": signal.median().where(signal.count() >= 90),
                    "steps": motion.sum(min_count=210),
                    "seconds": count.where(count >= 210),
                }
            )
            row = windows(table, "5min")
            if row is not None:
                out.append(row)
    return out


def watch(path):
    out = []
    with ZipFile(path) as z:

        def channel(leaf):
            file = next(
                n
                for n in z.namelist()
                if n.startswith("mturkfitbit_export_4.")
                and n.endswith("/" + leaf + "_merged.csv")
            )
            with z.open(file) as handle:
                t = pd.read_csv(
                    handle,
                    index_col=1,
                    parse_dates=[1],
                    date_format="%m/%d/%Y %I:%M:%S %p",
                )
            return dict(tuple(t.groupby("Id")))

        hr = channel("heartrate_seconds")
        steps = channel("minuteStepsNarrow")
        for k in sorted(hr.keys() & steps.keys()):
            v = hr[k].Value
            s = steps[k].Steps
            if not (s.index.is_unique and v.index.is_unique):
                raise ValueError("repeated timestamps")
            sig = v[v.between(35, 220)].resample("5min")
            total = s[s >= 0].resample("5min").sum(min_count=5)
            table = pd.DataFrame(
                {
                    "hr": sig.median().where(sig.count() >= 20),
                    "steps": total,
                    "seconds": 300.0,
                }
            )
            row = windows(table, "30min")
            if row is not None:
                out.append(row)
    return out


def design(example, net):
    hist, t, y, n, steps, *seconds = example
    forecast = np.mean([reference.recurrent(m, hist, t) for m in net], axis=0)
    phase = t * np.pi / 720
    x = pd.DataFrame(hist)
    last = hist[:, -1]
    w = pd.DataFrame(steps / (seconds[0] if seconds else 300))
    v = np.stack(
        [
            np.ones(len(t)),
            np.sin(phase),
            np.cos(phase),
            (forecast - 75) / 15,
            (last - 75) / 15,
            (x.mean(axis=1) - 75) / 15,
            x.std(axis=1, ddof=0) / 15,
            (last - x.iloc[:, -6:].mean(axis=1)) / 15,
            (forecast - last) / 15,
            x.isna().mean(axis=1),
            w.iloc[:, -1].fillna(0),
            w.iloc[:, -6:].mean(axis=1).fillna(0),
            w.mean(axis=1).fillna(0),
            w.iloc[:, -3:].max(axis=1).fillna(0),
            (steps[:, -3:] >= 300).any(1),
            w.iloc[:, -1].isna(),
            w.isna().mean(axis=1),
        ],
        axis=1,
    )
    return v.clip(-3, 3), abs(y - forecast), n >= 300


def fit(rows, net, expected):
    x, y = [], []
    for row in rows:
        a, e, _ = design(row, net)
        w = (len(rows) * len(e)) ** -0.5
        x.append(w * a)
        y.append(w * np.log1p(e))
    assert sum(map(len, x)) == read("activity_fit.json")["counts"]["windows"]
    p = x[0].shape[1]
    x.append(0.1 * np.eye(p)[1:])
    y.append(np.zeros(p - 1))
    beta = np.linalg.lstsq(np.vstack(x), np.concatenate(y), rcond=None)[0]
    np.testing.assert_allclose(beta, expected, atol=5e-6, rtol=0)
    print(
        "Spanish fit checked, max absolute difference",
        abs(beta - expected).max(),
        flush=True,
    )
    return beta


def forecast(rows, net, beta):
    result = []
    for row in rows:
        x, e, m = design(row, net)
        scale = np.clip(np.exp(x @ beta), 1.0, 60.0)
        result.append((e, scale, m))
    return result


def calibrate(samples):
    v = np.vstack([np.column_stack([e, e / s]) for e, s, _ in samples])
    weights = np.concatenate([np.repeat(1 / len(e), len(e)) for e, _, _ in samples])
    return [np.quantile(a, 0.9, method="inverted_cdf", weights=weights) for a in v.T]


def verify(title, rows, report, external=None):
    assert len(rows) == report["overall"]["people"]
    assert sum(len(row[0]) for row in rows) == report["overall"]["origins"]
    all_rows, matched, active = [], [], []
    for i, (e, s, mask) in enumerate(rows):
        r, q = external if external else calibrate(rows[:i] + rows[i + 1 :])
        full = r * np.ones_like(s)

        def calc(radius, e=e):
            inside = abs(e) <= radius
            return np.array(
                [
                    e,
                    inside,
                    2 * radius,
                    2 * radius + 20 * np.where(inside, 0, e - radius),
                ]
            ).T

        values = np.stack([calc(full), calc(s * q)], axis=1)
        all_rows.append(values.mean(0))
        if mask.sum() >= 5:
            matched.append(values.mean(0))
            active.append(values[mask].mean(0))

    def group(summary, part):
        assert len(summary) == part["people"]
        if len(summary) < 5:
            assert "methods" not in part
            return
        for method, average in zip(
            ("pooled", "scale"), np.mean(summary, 0), strict=True
        ):
            ref = part["methods"][method]
            target = [ref[k] for k in ("mae", "coverage", "width", "score")]
            np.testing.assert_allclose(average, target, atol=3e-4, rtol=0)

    group(all_rows, report["overall"])
    group(matched, report["matched"]["all"])
    group(active, report["matched"]["high"])
    if len(active) >= 5:
        change = np.array(active)[:, 1, 1] - np.array(matched)[:, 1, 1]
        main = report["matched"]["gap_pp"]["scale"]
        assert main["lower"] == int((change < 0).sum())
        assert abs(change.mean() * 100 - main["delta"]) < 1e-5
    print(title, "matched pooled and scaled results,", len(rows), "groups", flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for k in ("hupa", "mmash", "survey", "scale"):
        p.add_argument(k, type=Path)
    args = p.parse_args()
    net = read("rollout_fit.json")["net"]
    expected = np.asarray(json.loads(args.scale.read_text())["60"])
    beta = fit(reference.load(args.hupa, with_steps=True), net, expected)
    patients = forecast(mmash(args.mmash), net, beta)
    verify("MMASH", patients, read("activity_test.json")["primary"]["60"])
    survey = forecast(watch(args.survey), net, beta)
    trial = read("activity_watch.json")["primary"]
    verify("survey", survey, trial["60"])
    verify(
        "survey without local calibration",
        survey,
        trial["external"],
        calibrate(patients),
    )


if __name__ == "__main__":
    main()
