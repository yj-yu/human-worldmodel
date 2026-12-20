"""Two periods of the 2016 crowd-sourced Fitbit survey, kept separate.

Furberg, Brinton, Keating and Ortiz (CC BY 4.0, 10.5281/zenodo.53894),
via the arashnic/fitbit v2 mirror on Kaggle. See FITBIT_PROTOCOL.md.
Read only timestamped heart rates and minute steps. ID is a group label.
"""

from __future__ import annotations

from collections import Counter
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import activity_mmash as core
    from . import rollout_train as train
else:
    import activity_mmash as core
    import rollout_train as train

DIGEST = "0915f477e397f8001c5c911f761af25ead49886c4a0d60d846119c60f608f9ba"
COLUMNS = {
    "heartrate_seconds": ["Id", "Time", "Value"],
    "minuteStepsNarrow": ["Id", "ActivityMinute", "Steps"],
}
FOLDERS = ("3.12.16-4.11.16", "4.12.16-5.12.16")
EPOCH = np.datetime64("2016-03-12")
CUTOFF = int((np.datetime64("2016-04-12") - EPOCH) / np.timedelta64(1, "s"))
END = int((np.datetime64("2016-05-13") - EPOCH) / np.timedelta64(1, "s"))


def members(z):
    digest = sha256()
    files = {}
    for folder in FOLDERS:
        files[folder] = {}
        for field in sorted(COLUMNS):
            name = (
                f"mturkfitbit_export_{folder}/Fitabase Data {folder}/{field}_merged.csv"
            )
            if z.getinfo(name).file_size > 100_000_000:
                raise ValueError("unexpected size")
            digest.update(
                (sha256(z.read(name)).hexdigest() + " " + name + "\n").encode()
            )
            files[folder][field] = name
    if digest.hexdigest() != DIGEST:
        raise ValueError("expected version 2 of the Fitbit mirror")
    return files


def summarize(t, v, steps, counts):
    import pandas as pd

    sample = pd.Series(v, index=t)
    if steps:
        if (t % 60).any():
            raise ValueError("not minute data")
        good = (~sample.index.duplicated(keep=False)) & (v >= 0) & np.isfinite(v)
        series = sample[good]
        total = series.groupby(series.index // 300).sum(min_count=5).dropna()
        counts["step_bins"] += len(total)
        return {int(i): (n, 300) for i, n in total.items()}
    keep = np.isfinite(v) & (v >= 35) & (v <= 220)
    series = sample[keep].groupby(level=0).median()
    bins = series.groupby(series.index // 300)
    hr = bins.median().where(bins.size() >= 20).dropna()
    counts["pulse_bins"] += len(hr)
    return hr.to_dict()


def stream(z, name, field, later, counts):
    import pandas as pd

    keys = COLUMNS[field]
    with z.open(name) as handle:
        df = pd.read_csv(handle, dtype={"Id": str})
    if list(df) != keys or df.Id.isna().any():
        raise ValueError("schema changed")
    u = pd.to_datetime(df[keys[1]], format="%m/%d/%Y %I:%M:%S %p", errors="raise")
    t = (u.to_numpy(dtype="datetime64[s]") - EPOCH).astype(np.int64)
    if not ((t >= 0) & (t < END)).all():
        raise ValueError("outside recording")
    df["second"] = t
    counts[field + "_rows"] = len(df)
    df = df[(t >= CUTOFF) == later]
    counts[field + "_retained"] = len(df)
    counts[field + "_ids"] = df.Id.nunique()
    is_step = field == "minuteStepsNarrow"
    return {
        key: summarize(
            g.second.to_numpy(), g[keys[2]].to_numpy(dtype=float), is_step, counts
        )
        for key, g in df.groupby("Id")
    }


def period(z, files, later):
    counts = Counter()
    records = []
    rates, steps = (stream(z, files[k], k, later, counts) for k in COLUMNS)
    missing = set(rates) - set(steps)
    counts["no_steps"] = len(missing)
    for i, key in enumerate(sorted(set(rates) & set(steps))):
        hr, stride = rates[key], steps[key]
        result = (
            core.windows(hr, stride, i, counts, half_hour_only=True)
            if hr and stride
            else None
        )
        if result is None:
            counts["no_windows"] += 1
        else:
            records.append(result[:-1])
    counts["groups"] = len(records)
    if len(records) < 5:
        return set(rates), (None, dict(counts))
    return set(rates), (
        *(np.concatenate(v) for v in zip(*records, strict=True)),
        dict(counts),
    )


def load(path: Path):
    if path.resolve().is_relative_to(train.HERE.parents[1]):
        raise ValueError("keep files outside checkout")
    with ZipFile(path) as z:
        files = members(z)
        a, early = period(z, files[FOLDERS[0]], False)
        b, late = period(z, files[FOLDERS[1]], True)
        return early, late, len(a & b)
