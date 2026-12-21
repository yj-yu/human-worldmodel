"""Repeated CGM meal panels. Output arrays contain no participant names or dates.

Axes within a release are person, food, repetition, minute sample.
A missing episode is a row of NaNs. No samples from it are used.
"""

from __future__ import annotations

import csv
from collections import defaultdict
from datetime import datetime
from hashlib import file_digest
from pathlib import Path

import numpy as np

if __package__:
    from . import transfer
else:
    import transfer

CGM_SHA256 = "53d8ea2b3fa560b87183485186a01f34678aa55bc9f9351a31c0b611846b6f72"
PLAIN = ("Beans", "Berries", "Bread", "Grapes", "Pasta", "Potatoes", "Rice")
PRELOAD = ("Rice", "Rice+Fat", "Rice+Fiber", "Rice+Protein")
HALL = tuple(sorted(transfer.RECIPES))
TIMES = tuple(transfer.TIMES)
L = len(TIMES)


def checked(path: Path, digest: str):
    with path.open("rb") as handle:
        if file_digest(handle, "sha256").hexdigest() != digest:
            raise ValueError("Unexpected CGM release")


def pack(names, subjects, episodes):
    table = np.full((len(subjects), len(names), 2, L), np.nan)
    index = {x: i for i, x in enumerate(sorted(subjects))}
    for (subject, name, number), values in episodes.items():
        if name in names and number in ("1", "2") and values is not None:
            table[index[subject], names.index(name), int(number) - 1] = values
    return table


def counts(x):
    valid = np.isfinite(x).all(axis=-1)
    n = valid.all(axis=-1).sum(axis=-1)
    return {
        "ids": len(x),
        "peopleWithData": valid.any(axis=(1, 2)).sum(),
        "completeEpisodes": valid.sum(),
        "completeByFoodAndLabel": valid.sum(axis=0),
        "bothByFood": valid.all(axis=-1).sum(axis=0),
        "peopleWithTwoRepeatedFoods": np.count_nonzero(n >= 2),
    }


def wu(path: Path):
    checked(path, CGM_SHA256)
    records = defaultdict(dict)
    subjects = set()
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            subject = row["subject"]
            subjects.add(subject)
            food = row["foods"]
            if food != row["food"] + (
                "+" + row["mitigator"] if row["mitigator"] else ""
            ):
                raise ValueError("Inconsistent food and preload labels")
            episode = records[(subject, food, row["rep"])]
            when = int(row["mins_since_start"])
            if when in episode:
                raise ValueError("Duplicate minute")
            episode[when] = float(row["glucose"] or np.nan)
    delta, level = {}, {}
    for key, episode in records.items():
        if sorted(episode) != list(range(-25, 171, 5)):
            raise ValueError("Unexpected CGM grid")
        raw = np.array([episode[m] for m in TIMES])
        base = [episode[m] for m in transfer.BASE]
        if np.isfinite(raw).all() and np.isfinite(base).all():
            level[key] = raw
            delta[key] = raw - np.median(base)
    plain = pack(PLAIN, subjects, delta)
    rice = pack(PRELOAD, subjects, delta)
    raw = pack(PLAIN, subjects, level)
    return (
        plain,
        rice,
        raw,
        {
            "availableEpisodes": len(records),
            "plain": counts(plain),
            "rice": counts(rice),
            "eligibleBeforeQuality": {
                k: sum(name in foods and num in {"1", "2"} for _, name, num in records)
                for k, foods in (("plain", PLAIN), ("rice", PRELOAD))
            },
        },
    )


def hall(path: Path):
    checked(path, transfer.S6)
    records = defaultdict(list)
    subjects = set()
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            subject = row["userID"]
            subjects.add(subject)
            name, num = row["Meal"].split()
            if name not in HALL or num not in {"1", "2"}:
                raise ValueError("Unexpected meal")
            records[subject, name, num].append(
                (datetime.fromisoformat(row["time"]), row["GlucoseValue"])
            )
    values = {k: transfer.window(sequence) for k, sequence in records.items()}
    table = pack(HALL, subjects, values)
    return table, {"availableEpisodes": len(records), **counts(table)}
