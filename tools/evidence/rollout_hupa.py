"""Separate test of pulse coverage by step count. See HUPA_PROTOCOL.md.

Input: HUPA-UCM v1 (Hidalgo et al., DOI 10.17632/3hbcscwz44.1, CC BY
4.0). Use only raw daily watch data and, for sensitivity, past historic
glucose values. No preprocessed, treatment or manual scan data are used.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from statistics import median
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import rollout_data as data
    from . import rollout_model as model
    from . import rollout_score as score
    from . import rollout_train as train
else:
    import rollout_data as data
    import rollout_model as model
    import rollout_score as score
    import rollout_train as train

PLAN = "cdabce57cdb40cc6a2dcf40bb3eda0747c1a3319"
DIGEST = "45713b9d9a1cedcfb2b81ab5520b08bc06d8cee0d6c03f161ca235c0687598bf"
FROZEN = "e0168d7c928e8c64b10d7a0d537e78d8d6e829871a762359ebc8296be73e30af"
REPORT = train.HERE / "rollout_hupa.json"
STEPS = np.subtract(data.ENDPOINTS, 1)


def files(z):
    content = sha256()
    group = defaultdict(list)
    for path in sorted(z.namelist()):
        if not (
            "/Raw_Data/" in path
            and path.endswith(".csv")
            and any(k in path for k in ("_heart_", "_steps_", "_free_style_sensor_"))
        ):
            continue
        member = z.getinfo(path)
        if member.file_size > 15_000_000:
            raise ValueError("unexpected file size")
        content.update(
            (sha256(z.read(member)).hexdigest() + " " + path + "\n").encode()
        )
        group[path.split("/Raw_Data/")[1].split("/")[0]].append(path)
    if content.hexdigest() != DIGEST or len(group) != 25:
        raise ValueError("Use the original v1 release. File contents or paths changed.")
    return [group[k] for k in sorted(group)]


def watch(raw, first, steps, counts):
    """Parse fixed-width, second-stamped rates or minute-stamped steps."""
    rows = raw.decode("utf-8-sig").splitlines()
    if rows[0] != ("dateTime,value" if steps else "Time,Heart Rate"):
        raise ValueError("watch format changed")
    if len(rows) == 1:
        return {}

    def stamps(row):
        return int(row[:2]) * 3600 + int(row[3:5]) * 60 + int(row[6:8])

    times = np.fromiter((stamps(row) for row in rows[1:]), np.int64)
    v = np.fromiter((float(row[9:]) for row in rows[1:]), np.float64)
    counts["step_minutes" if steps else "rate_rows"] += len(v)
    if np.any((times < 0) | (times >= 86400)):
        raise ValueError("watch times")
    if steps:
        if (times % 60).any():
            raise ValueError("unexpected step frequency")
        t = times // 60
        raw_steps = np.full(1440, np.nan)
        raw_steps[t] = v
        raw_steps[(np.bincount(t, minlength=1440) != 1) | (raw_steps < 0)] = np.nan
        totals = raw_steps.reshape((288, 5)).sum(1)
        return {first + i: a for i, a in enumerate(totals) if np.isfinite(a)}
    good = (v >= 35) & (v <= 220)
    t = times[good]
    v = v[good]
    if (np.diff(t) <= 0).any():
        # One sample per second even in the event of repeated records.
        import pandas as pd

        series = pd.Series(v, index=t).groupby(level=0).median()
        t = series.index.to_numpy()
        v = series.to_numpy()
    bins = t // 300
    starts = np.r_[0, np.cumsum(np.bincount(bins, minlength=288))]
    return {
        first + i: float(np.median(v[starts[i] : starts[i + 1]]))
        for i in np.flatnonzero(np.diff(starts) >= 20)
    }


def historical(raw, counts):
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252", errors="replace")
    rows = text.splitlines()
    k = next(i for i, t in enumerate(rows) if "Tipo de registro" in t)
    delimiter = max(("\t", ";", ","), key=rows[k].count)
    records = csv.reader(rows[k:], delimiter=delimiter)
    headers = next(records)
    j = headers.index("Tipo de registro")
    if headers[j - 1] not in ("Hora", "Sello de tiempo del dispositivo") or headers[
        j + 1
    ] not in ("Histórico glucosa (mg/dL)", "Historial de glucosa mg/dL"):
        raise ValueError("historic column")
    for row in records:
        if len(row) <= j + 1 or not row[j + 1]:
            continue
        raw_time = row[j - 1]
        fmt = (
            "%Y/%m/%d"
            if raw_time[:4].isdigit() and raw_time[4] == "/"
            else ("%d-%m-%Y" if "-" in raw_time else "%d/%m/%y")
        )
        stamp = datetime.strptime(raw_time, fmt + " %H:%M")
        value = float(row[j + 1].replace(",", "."))
        if 40 <= value <= 400:
            counts["past_cgm_rows"] += 1
            yield data.index(stamp), value


def participant(z, paths, num, counts):
    pulse, steps = {}, {}
    glucose = defaultdict(list)
    for path in paths:
        raw = z.read(path)
        if "_free_style_sensor_" in path:
            for t, y in historical(raw, counts):
                glucose[t].append(y)
            continue
        day = re.search(r"(\d{4}-\d\d-\d\d)\.csv$", path).group(1)
        first = data.index(datetime.fromisoformat(day))
        step = "_steps_" in path
        out = steps if step else pulse
        out.update(watch(raw, first, step, counts))
    if not pulse or not steps:
        counts["no_watch_pair"] += 1
        return None
    start = min(pulse)
    n = max(pulse) + 1 - start
    if n > 288 * 1000:
        raise ValueError("unexpected span")
    # Glucose is only retained for the separate sparse-history analysis.
    signals = np.full((n, 2), np.nan, dtype=np.float32)
    walk = np.full(n, np.nan)
    for t, v in pulse.items():
        signals[t - start, 1] = v
    for t, v in steps.items():
        if 0 <= t - start < n:
            walk[t - start] = v
    for t, v in glucose.items():
        if 0 <= t - start < n:
            signals[t - start, 0] = median(v)
    origins = np.arange(24 + (-start) % 6, n - 24 + 1, 6)
    counts["origins"] += len(origins)
    blocks = origins[:, None] + np.arange(-24, 24)
    samples = signals[blocks]
    stride = walk[blocks]
    endpoint = STEPS + 24
    keep = np.isfinite(samples[:, 23, 1]) & (
        np.isfinite(samples[:, :24, 1]).sum(1) >= 18
    )
    counts["incomplete_past_rate"] += int((~keep).sum())
    for name, values in (
        ("pulse", samples[:, endpoint, 1]),
        ("steps", stride[:, endpoint]),
    ):
        ok = np.isfinite(values).all(1)
        counts["incomplete_" + name] += int((keep & ~ok).sum())
        keep &= ok
    used = int(keep.sum())
    if not used:
        return None
    counts["windows"] += used
    logs = data.logs(start, n, (), (), counts, False)
    logs[:, 12:] = 0
    return np.full(used, num), logs[blocks[keep]], samples[keep], stride[keep]


def load(path):
    if path.resolve().is_relative_to(train.HERE.parents[1]):
        raise ValueError("keep data outside checkout")
    counts = Counter()
    with ZipFile(path) as z:
        paths = files(z)
        rows = [participant(z, group, i, counts) for i, group in enumerate(paths)]
    used = [r for r in rows if r is not None]
    counts["people"] = len(used)
    return (
        *(np.concatenate(arr, axis=0) for arr in zip(*used, strict=True)),
        dict(counts),
    )


def radii(ids, errors, high):
    """Learn no bounds from the scored person's calibration or test data."""
    pooled = np.zeros(len(ids))
    local = np.zeros(len(ids))
    fallback = np.zeros(len(ids), bool)

    def quant(keep):
        _, ii, n = np.unique(ids[keep], return_inverse=True, return_counts=True)
        return score.quantile(1.0 / n[ii], errors[keep])

    for person in np.unique(ids):
        eligible = ids != person
        base = quant(eligible)
        pooled[~eligible] = base
        for stratum in [high, ~high]:
            take = eligible & stratum
            valid = np.count_nonzero(take) >= 30 and len(np.unique(ids[take])) >= 4
            local[~eligible & stratum] = quant(take) if valid else base
            fallback[~eligible & stratum] = not valid
    return pooled, local, fallback


def interval(error, radius):
    return np.stack(
        (error <= radius, 2 * radius, 2 * radius + 20 * np.maximum(0, error - radius)),
        axis=1,
    )


def high_step(ids, errors, high):
    # Match the people, not just the number of windows, across contexts.
    selected, n = np.unique(ids[high], return_counts=True)
    keep = np.isin(ids, selected[n >= 5])
    only = keep & high
    out = {
        "people": len(selected[n >= 5]),
        "origins": int(keep.sum()),
        "high_origins": int(only.sum()),
    }
    if out["people"] < 5:
        return out
    base, conditional, fallback = radii(ids, errors, high)
    out["fallback_origins"] = int(fallback[keep].sum())
    for key, take in [("all", keep), ("high", only)]:
        out[key] = {"mae": float(score.person_mean(ids[take], errors[take]).mean())}
    for key, r in [("pooled", base), ("oracle", conditional)]:
        stats = interval(errors, r)
        all_rows = score.person_mean(ids[keep], stats[keep])
        active = score.person_mean(ids[only], stats[only])
        delta = score.contrast(100 * (active[:, 0] - all_rows[:, 0]))
        delta["lower"] = delta.pop("improved")
        out[key + "_gap_pp"] = delta
        for k, a in (("all", all_rows), ("high", active)):
            out[k][key] = dict(
                zip(
                    ("coverage", "width", "interval_score"), a.mean(axis=0), strict=True
                )
            )
    return out


def estimate(ensemble, ids, logs, obs, steps, kind):
    # No target pulse, later glucose or later motion enters a sensor history.
    prefix = obs[:, :24].copy()
    present = np.isfinite(prefix[:, :, 0])
    subset = np.ones(len(ids), bool)
    if kind == "sparse":
        subset = (present.sum(1) >= 5) & present[:, -4:].any(axis=1)
    else:
        prefix[:, :, 0] = np.nan
    if kind == "hold":
        y = prefix[:, 23:24, 1]
    else:
        u = logs[subset].copy()
        if kind == "proxy":
            available = np.isfinite(steps[subset])
            u[:, :, 6] = steps[subset] >= 300
            u[:, :, 14] = available
        x = np.concatenate((u, model.sensors(prefix[subset])), axis=-1)
        y = score.endpoint(ensemble, x)[:, :, 1]
    diff = np.abs(y - obs[subset][:, STEPS + 24, 1])
    if not np.isfinite(diff).all():
        raise ValueError("bad forecasts")
    all_ids = ids[subset]
    out = {"people": len(np.unique(all_ids)), "origins": int(subset.sum())}
    out["mae"] = score.person_mean(all_ids, diff).mean(axis=0)
    for threshold in (300, 200, 400) if kind == "primary" else (300,):
        out[str(threshold)] = {
            str(step * 5): high_step(
                all_ids, diff[:, i], steps[subset, 23 + step] >= threshold
            )
            for i, step in enumerate(data.ENDPOINTS)
        }
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--check", action="store_true")
    opts = p.parse_args()
    fit = train.FIT.read_bytes()
    if sha256(fit).hexdigest() != FROZEN:
        raise ValueError("use frozen weights")
    ensemble, _ = train.restore(json.loads(fit))
    ids, logs, obs, step, counts = load(opts.archive)
    print(counts, flush=True)
    out = {"protocol": PLAN, "snapshot": DIGEST, "weights": FROZEN, "counts": counts}
    for kind in ("primary", "hold", "sparse", "proxy"):
        out[kind] = score.clean(estimate(ensemble, ids, logs, obs, step, kind))
        print(kind, out[kind]["300"]["60"], flush=True)
    text = json.dumps(out, sort_keys=True, allow_nan=False, indent=2) + "\n"
    if opts.check:
        if REPORT.read_text() != text:
            raise SystemExit("HUPA-UCM result mismatch")
    else:
        REPORT.write_text(text)


if __name__ == "__main__":
    main()
