"""Check the one-step findings under alternative solvers, clocks and targets.

Study inputs stay in memory. The only file output is the aggregate report.
The main analysis, guards and decision are defined before this supplement.
"""

from __future__ import annotations

import argparse
import io
import json
import zipfile
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import fruit_source as bath
    from . import meal_next_transfer as transfer
else:
    import fruit_source as bath
    import meal_next_transfer as transfer

m = transfer.m
source = transfer.devices.source
PLAN = "28a0a571cfe741a3963adc6f0b05ef208aaa3c81"
EXT = "d1d4aff391b9e881379657fa4c6a275c1f37b39b5ff2f2503abecdb954b500aa"
DEST = m.ROOT / "meal_next_clock.json"


def frozen():
    fit = transfer.frozen()
    raw = m.EXT.read_bytes()
    if sha256(raw).hexdigest() != EXT:
        raise ValueError("Transfer study changed")
    ext = json.loads(raw)
    if (ext["plan"], ext["fit"], ext["internal"], ext["lock"]) != (
        m.PLAN,
        transfer.FIT,
        transfer.DEV,
        transfer.LOCK,
    ):
        raise ValueError("Inconsistent transfer and development files")
    return fit, json.loads(m.DEV.read_bytes()), ext


def equal(left, right):
    a, b = np.asarray(left), np.asarray(right)
    if a.shape != b.shape or not np.allclose(a, b, atol=2e-8, rtol=0):
        raise ValueError(
            "The independent computation disagrees with the earlier result"
        )


def held_out_range(values):
    if len(values) < 2 or not np.isfinite(values).all():
        raise ValueError("Need more than one person")
    deleted = (np.sum(values) - values) / (len(values) - 1)
    return [deleted.min(), deleted.max()]


def statistics(delta):
    random = np.random.default_rng(80719)
    draws = random.choice(len(delta), size=(10000, len(delta)), replace=True)
    return {
        "difference": delta.mean(),
        "interval": np.quantile(delta[draws].mean(axis=1), [0.025, 0.975]),
        "delete_one": held_out_range(delta),
        "improved": int(np.sum(delta < 0)),
        "ties": int(np.sum(delta == 0)),
    }


def mean_errors(ids, errors):
    # Keep multiple visits from the same person together.
    return np.stack([errors[ids == key].mean(axis=0) for key in np.unique(ids)])


def paired(ids, pred, hold, sensor, meter):
    current = np.column_stack((hold, pred))
    outcomes = np.column_stack((sensor, meter))
    mae = mean_errors(ids, abs(current[:, :, None] - outcomes[:, None, :]))
    delta = mae[:, 1] - mae[:, 0]
    result = {"people": len(delta), "checks": len(ids)}
    for i, key in enumerate(("sensor", "meter")):
        result[key] = {
            "hold": mae[:, 0, i].mean(),
            "alternative": mae[:, 1, i].mean(),
            **statistics(delta[:, i]),
        }
    result["meter_minus_sensor"] = statistics(delta[:, 1] - delta[:, 0])
    return result


def crossover(directory, download=False):
    meter, cgm = bath.read(directory, download)
    times = [30, 45, 60, 90, 120]
    i = [t // 15 for t in times]
    targets = meter[:, :, [bath.METER.index(t) for t in times]]
    sensor = cgm[:, :, i]
    hold = cgm[:, :, [j - 1 for j in i]]
    prior = cgm[:, :, [j - 2 for j in i]]
    if (
        hold.shape != (15, 7, 5)
        or not np.isfinite(targets + sensor + hold + prior).all()
    ):
        raise ValueError("Incomplete crossover")
    pred = hold + np.clip((hold - prior) / 2, -60, 60)
    return {
        "source": bath.WORKBOOK,
        "times": times,
        **paired(
            np.repeat(np.arange(15), 35),
            pred.ravel(),
            hold.ravel(),
            sensor.ravel(),
            targets.ravel(),
        ),
    }


def meal_checks(panel, expected, coef=None):
    # Regenerate the rotating fits for held-out Brno, or use the shipped Duke fit.
    result = {k: np.zeros_like(panel.truth) for k in m.METHODS}
    if coef is None:
        _, key = np.unique(panel.ids, return_inverse=True)
        for fold in range(6):
            test = key % 6 == fold
            rows = panel.take(~test & (key % 6 != ((fold + 1) % 6)))
            w = m.learn(rows.ids, rows.past, rows.previous, rows.truth)
            group = panel.take(test)
            for k, v in m.predict(group.past, group.previous, w).items():
                result[k][test] = v
    else:
        result = m.predict(panel.past, panel.previous, coef)
    means = {
        k: mean_errors(panel.ids, abs(v - panel.truth)).mean(axis=1)
        for k, v in result.items()
    }
    ranges = {}
    for k in ("hold", "pooled"):
        key = f"local_vs_{k}"
        delta = statistics(means["local"] - means[k])
        ref = expected["paired"][key]["mae"]
        for name in ("difference", "interval", "improved"):
            equal(delta[name], ref[name])
        ranges[key] = delta["delete_one"]
    return ranges


def adaptive_svd(days, readings, prior):
    """An alternative to three-variable normal equations on the exact sensor grid."""
    med = np.nanmedian(days, axis=1)

    def features(a, b, c):
        return np.clip(
            np.stack([(c - b) / 20, (b - a) / 20, (c - med[:, None]) / 40], axis=-1),
            -3,
            3,
        )

    a, b, c, nxt = (days[:, j : j + 92] for j in range(4))
    complete = np.isfinite(a + b + c + nxt)
    scale = np.sqrt(complete.sum(axis=1))
    x = np.where(complete[:, :, None], features(a, b, c), 0) / scale[:, None, None]
    y = np.where(complete, np.clip((nxt - c) / 20, -3, 3), 0) / scale[:, None]
    u, s, vh = np.linalg.svd(x, full_matrices=False)
    error = y - (x @ prior)
    residual = np.einsum("nqi,nq->ni", u, error)
    change = np.einsum("nij,ni->nj", vh, residual * s / (s * s + 0.1))
    current = features(*(readings[:, [i]] for i in range(3)))[:, 0]
    hold = readings[:, 2]
    local = hold + 20 * np.clip((current * (prior + change)).sum(axis=1), -3, 3)
    return np.column_stack((hold, local))


def extract(rows, prior):
    """Index by each absolute outcome timestamp, not elapsed issue minutes."""
    header = tuple(v.strip() for v in rows[0])
    if header == ("Date", "CGM", "CBG"):
        return None
    if header != source.HEADERS:
        raise ValueError("Unexpected device columns")

    def level(v):
        return float(v) if type(v) in (int, float) and 20 <= v <= 600 else np.nan

    data = [(t, level(s), level(b)) for t, s, b in rows[1:] if isinstance(t, datetime)]
    stamps = np.array([t for t, _, _ in data], dtype="datetime64[m]").astype(np.int64)
    if not (np.diff(stamps) > 0).all():
        raise ValueError("Invalid timestamp sequence")
    sensor, meter = np.asarray([v for _, *v in data]).T

    def lookup(times):
        index = np.searchsorted(stamps, times)
        return np.where(stamps[index] == times, sensor[index], np.nan)

    # Day bins begin at s−1515 and end with s−105. Reference meal time is s−75.
    history = lookup(stamps[:, None] - np.arange(1515, 90, -15))
    windows = sum(history[:, i : i + 92] for i in range(4))
    obs = lookup(stamps[:, None] - [45, 30, 15, 0])
    keep = (stamps >= stamps[0] + 75) & np.isfinite(obs).all(axis=1)
    keep &= (np.isfinite(history).sum(axis=1) >= 76) & (
        np.isfinite(windows).sum(axis=1) >= 32
    )
    if not keep.any():
        return None
    obs = obs[keep]
    pred = adaptive_svd(history[keep], obs[:, :3], prior)
    return stamps[keep], np.column_stack((pred, obs[:, 3], meter[keep]))


def common(times, rows):
    """Each returned row index targets 15 minutes before, at or after the same meter row."""
    meter_times = times[np.isfinite(rows[:, 3])]
    around = meter_times[:, None] + [-15, 0, 15]
    neighbors = np.searchsorted(times, around).clip(0, len(times) - 1)
    return neighbors[(times[neighbors] == around).all(axis=1)]


def groups(raw, group, prior, expected):
    people = {}
    ids, rows, selected, subset = [], [], [], []
    with zipfile.ZipFile(io.BytesIO(raw)) as f:
        for name in sorted(f.namelist()):
            match = source.RECORD.fullmatch(name)
            if not match or match[1] != group:
                continue
            person = people.setdefault(match[2], len(people))
            res = extract(source.rows(f.read(name), name.endswith(".xlsx")), prior)
            if res is None:
                continue
            times, block = res
            ids.extend([person] * len(block))
            rows.append(block)
            ix = common(times, block)
            if len(ix):
                selected.extend([person] * len(ix))
                subset.append(block[ix])
    who = np.array(ids)
    hold, pred, sensor, meter = np.concatenate(rows).T
    all_mae = mean_errors(
        who, np.column_stack((abs(hold - sensor), abs(pred - sensor)))
    )
    equal(
        [len(who), len(all_mae)],
        [expected["all"]["forecasts"], expected["all"]["people"]],
    )
    for j, k in enumerate(("hold", "local")):
        equal(all_mae[:, j].mean(), expected["all"]["methods"][k]["mae"])
    summary = statistics(all_mae[:, 1] - all_mae[:, 0])
    equal(
        summary["interval"],
        expected["all"]["paired"]["local_vs_hold"]["mae"]["interval"],
    )
    complete = np.isfinite(meter)
    exact = paired(
        who[complete], pred[complete], hold[complete], sensor[complete], meter[complete]
    )
    ref = expected["meter"]
    equal([exact["people"], exact["checks"]], [ref["people"], ref["checks"]])
    for key in ("meter", "sensor", "meter_minus_sensor"):
        for metric in ("difference", "interval"):
            equal(exact[key][metric], ref["vs_hold"]["local"][key][metric])
    for key in ("sensor", "meter"):
        equal(exact[key]["alternative"], ref["mae"]["local"][key])
        equal(exact[key]["hold"], ref["mae"]["hold"][key])
    near = np.concatenate(subset)
    return {
        "local_vs_hold": summary["delete_one"],
        "same_row": exact,
        "alignment": {
            str(offset): paired(
                np.asarray(selected),
                near[:, j, 1],
                near[:, j, 0],
                near[:, j, 2],
                near[:, 1, 3],
            )
            for j, offset in enumerate((-15, 0, 15))
        },
    }


def run(brno, duke, shanghai, fruit, download=False):
    fit, dev, ext = frozen()
    raw = source.archive(shanghai, download)
    r = {
        "plan": PLAN,
        "transfer": EXT,
        "brno": meal_checks(transfer.data.brno(brno, download)[0], dev["all"]),
        "duke": meal_checks(
            transfer.duke(duke, download)[0], ext["duke"]["all"], fit["pooled"]
        ),
        "shanghai": {
            group: groups(raw, group, np.array(fit["pooled"]), ext["shanghai"][group])
            for group in source.EXPECTED
        },
        "bath": crossover(fruit, download),
    }
    return r


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ("brno", "duke", "shanghai", "fruit"):
        p.add_argument(name, type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    report = run(args.brno, args.duke, args.shanghai, args.fruit, args.download)
    transfer.score.common.dump(DEST, report, args.check)
    print("Verified both Shanghai groups by absolute target time and SVD")
    for k, item in report["shanghai"].items():
        print(k, [v["meter"]["difference"] for v in item["alignment"].values()])
    print("Bath", report["bath"]["meter_minus_sensor"]["difference"])


if __name__ == "__main__":
    main()
