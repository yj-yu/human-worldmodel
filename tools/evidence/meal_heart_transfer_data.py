"""Release checks and causal one-minute observations for ECG and wrist transfer."""

from __future__ import annotations

import csv
import io
import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np

from . import meal_external as duke
from . import sensor_sources as brno
from .meal_heart_data import HORIZONS, WIDTH, window

REF = datetime(2000, 1, 1)


@dataclass(frozen=True)
class Sample:
    person: int
    session: int
    time: int
    # Estimated energy, C P F
    meal: tuple
    # Three columns: 15-min baseline, 30-min baseline, four endpoints
    readings: tuple


def checked(root, rel, digest):
    if not (root / rel).resolve().is_relative_to(root):
        raise ValueError("Source outside release")
    return brno.verified(root, rel, digest, "", False)


def archive(root, manifest):
    top = root.resolve()
    if top.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Please keep source records outside the checkout")
    data = checked(top, "SHA256SUMS.txt", manifest).decode("utf-8-sig")
    return {
        rel: digest
        for digest, rel in (line.split(maxsplit=1) for line in data.splitlines())
    }


def meal_groups(items, c):
    groups = []
    for stamp, carb, protein, fat in items:
        c["foodRows"] += 1
        moment = duke.date(stamp)
        if moment is None:
            c["badTime"] += 1
            continue
        index = int((moment - REF).total_seconds() // 60)
        grams = [brno.numeric(v) for v in (carb, protein, fat)]
        values = grams if all(q is not None and q >= 0 for q in grams) else [np.nan] * 3
        groups.append((index, values))
    starts = {}
    first = None
    for t, grams in sorted(groups, key=lambda row: row[0]):
        if first is None or t - first > 5:
            first = t
            starts[t] = np.zeros(3)
        starts[first] += grams
    return starts


def summarize(keys, rates):
    import pandas as pd

    mask = np.isfinite(rates) & (rates >= 30) & (rates <= 220)
    return pd.Series(rates[mask]).groupby(keys[mask]).agg(["count", "median"])


def ecg(rel, raw):
    import pandas as pd

    origin = int((datetime.fromisoformat(rel.split("_")[-2]) - REF).days * 1440)
    x = pd.read_csv(io.BytesIO(raw), delimiter=";", usecols=["QRS"]).QRS.to_numpy(float)
    delta = np.diff(x)
    valid = (x[:-1] >= 0) & (x[1:] < 86400000) & (delta > 0)
    minute = origin + (x[1:][valid] // 60000).astype(np.int64)
    return summarize(minute, 60000 / delta[valid])


def watch(raw):
    import pandas as pd

    table = pd.read_csv(io.BytesIO(raw), skipinitialspace=True)
    when = pd.to_datetime(
        table.datetime, format="mixed", dayfirst=False, errors="coerce"
    )
    valid = when.notna()
    minute = ((when[valid] - REF) // pd.Timedelta(minutes=1)).to_numpy(dtype=np.int64)
    rates = pd.to_numeric(table.hr[valid], errors="coerce").to_numpy(float)
    return summarize(minute, rates)


def sessions(root, site, c):
    import pandas as pd

    if site == "brno":
        root = (root / "but-cgm").resolve()
        files = archive(root, brno.MANIFEST)
        folders = sorted(
            {
                p[:6]
                for p in files
                if re.fullmatch(r"\d{6}/\d{6}_meals\.csv", p)
                and all(
                    f"{p[:6]}/{p[:6]}_{kind}.csv" in files
                    for kind in ("CGM", "activities", "sleep")
                )
                and any(
                    name.startswith(p[:6] + "/") and name.endswith("_HR.csv")
                    for name in files
                )
            }
        )
        persons = sorted({f[:3] for f in folders})
        if (len(persons), len(folders)) != (56, 60):
            raise ValueError("Brno release index changed")
        for j, key in enumerate(folders):
            filename = f"{key}/{key}_meals.csv"
            text = checked(root, filename, files[filename]).decode("utf-8-sig")
            groups = meal_groups(
                brno.parse(text, ("Time", "Carbs", "Protein", "Fats")), c
            )
            days = [
                rel
                for rel in files
                if rel.startswith(key + "/") and rel.endswith("_HR.csv")
            ]
            hr = pd.concat([ecg(rel, checked(root, rel, files[rel])) for rel in days])
            if not hr.index.is_unique:
                raise ValueError("Overlapping ECG files")
            c["hrFiles"] += len(days)
            yield persons.index(key[:3]), j, groups, hr
    elif site == "duke":
        root = root.resolve()
        files = archive(root, duke.SUMS)
        for j in range(1, 17):
            src = f"{j:03}/Food_Log_{j:03}.csv"
            name = f"{j:03}/HR_{j:03}.csv"
            text = checked(root, src, files[src]).decode("utf-8-sig")
            rows = csv.DictReader(io.StringIO(text))
            cols = ("time_begin", "total_carb", "protein", "total_fat")
            if not set(cols).issubset(rows.fieldnames or []):
                c["unknownSchema"] += 1
                continue
            groups = meal_groups((tuple(r[k] for k in cols) for r in rows), c)
            hr = watch(checked(root, name, files[name]))
            c["hrFiles"] += 1
            yield j, j, groups, hr
    else:
        raise ValueError("Missing site")


def read_site(root, site):
    c = Counter()
    samples = []
    for p, s, groups, table in sessions(root, site, c):
        c["sessions"] += 1
        c["starts"] += len(groups)
        signals = [table.loc[table["count"] >= n, "median"].to_dict() for n in (18, 30)]
        for t, (carb, protein, fat) in groups.items():
            if sum(t - 180 <= m <= t + 120 for m in groups) != 1:
                c["neighbor"] += 1
                continue
            kcal = 4 * (carb + protein) + 9 * fat
            if not np.isfinite(kcal):
                c["invalidMacros"] += 1
                continue
            if not 200 <= kcal <= 900:
                c["energy"] += 1
                continue
            data = []
            for hr in signals:
                data.append(
                    (
                        window(hr, t, 15),
                        window(hr, t, 30),
                        tuple(window(hr, t + h, WIDTH) for h in HORIZONS),
                    )
                )
            samples.append(Sample(p, s, t, (kcal, carb, protein, fat), tuple(data)))
    return samples, dict(c)
