"""Read public ATUS diary releases. No identifiers or individual rows are exported."""

from __future__ import annotations

import csv
import hashlib
import io
import itertools
import urllib.request
from collections.abc import Iterator
from pathlib import Path
from typing import NamedTuple
from zipfile import ZipFile

import numpy as np

BASE = "https://www.bls.gov/tus/datafiles/"
SHA256 = {
    "atusact_2016.zip": "6f1ed2e87f2292ffe19ec862f93e8607d6dfaa19400412ece0eacdc3284985c8",
    "atusact_2017.zip": "b44a5c12680d44eccd4b74bbd2ea879bca47bd2eb04a1d67caab93c46fa97767",
    "atusresp_2016.zip": "3f549e09eaa422bec8213202a45f146d312e3f4cd4b0c40df21a043f65b4a57f",
    "atusresp_2017.zip": "6b435434a890d1508cb1ff2460d22513eaffdbe496c530af87be3e33149e428c",
    "atusrost_2016.zip": "d6f661c63cedb1a23b6b0c56f2441321493b11286e416817b38d23f15df7996e",
    "atusrost_2017.zip": "2a1aa320d92216e298a64649e1f12f1da14f312df286ae190052044dc8d6eebc",
    "atusact-2018.zip": "b6dd4dc08642692a40097f754b09df058b9a4457b15052d2cab118ffb88dbeb9",
    "atusact-2019.zip": "2d0d90b3ade5e1a1b5ab69ea37135fb0faabb5cfb6c8dc53a1795dfc21fc3682",
    "atusresp-2018.zip": "0d554414fa190a21c0849faaa2cb4d8c532c8cccb55426962adb3d8e533c38c0",
    "atusresp-2019.zip": "821d2cf92596cc632bce8269425d0277f8a1010b357660da7c03b5c5341c4724",
    "atusrost-2018.zip": "8ccbb887275279695f840f6c0aea9dc746a84cd95f5b60ca42fbceaf7387277d",
    "atusrost-2019.zip": "cce6afa6796f11df412874d6875159038d4b99f6b1c28bae57e90af24da54410",
    "atusact-2022.zip": "c65dc462f1fe9132c4b07624e5e175e8bf09efec1419c9797d5c3f33856e68b1",
    "atusact-2023.zip": "c7f497f8ac91254b9ddf771f8de475dded5bc7ea39806a019e8cdee920989b33",
    "atusact-2024.zip": "b9d4a06482f6ac3a248fee87740537df13b9129ceb799f0d098fb27886153d2a",
    "atusact-2025.zip": "664314e9f0c7373534f10bb1450a1dfc2b50d04c7932ecfea090ff4a1c65bca3",
    "atusresp-2022.zip": "51fa57495816725cd27dfd35d79987b3c454fcb1938aefda25f0ec63b98789f4",
    "atusresp-2023.zip": "5b24084ffd4c618c14e096429f99f0efa87e1393d7902c6007f96dd8725ba90c",
    "atusresp-2024.zip": "0e9a9b0061ab0aafa763c23d3a64f7487ae17d0a4594e6445c0f79b8ce74e085",
    "atusresp-2025.zip": "77566d2864f1b96412a46ceeee9ea53709bc191b092f3573af04c17b2d409873",
    "atusrost-2022.zip": "a6cbde813e9b6b9cdf074467b4bc139202112ebd8d4727b10087852c0249f5ce",
    "atusrost-2023.zip": "f482824dade5bc9436170fef1175d0b26cae36b90eff772b71b5c977ea62b08a",
    "atusrost-2024.zip": "126b373b481a6ca572d87809bdf3554a883a86283124c31a7cd46011a82ad84f",
    "atusrost-2025.zip": "b10ac3ee0d2fd6229d8c0a1978a4497412f30b4ae16b24e393adc57a658ddd89",
}
CLASSES = ("sleep", "eat", "household", "work", "leisure", "exercise", "other")
N = len(CLASSES)
SLOTS = 95  # 04:00 through 03:30, inclusive
ELAPSED = (15, 30, 60, 120)
BINS = len(ELAPSED) + 2  # five elapsed ranges and left censoring
TRAIN = (2022, 2023, 2024)
TEST = 2025


class Diaries(NamedTuple):
    activity: np.ndarray
    weekend: np.ndarray
    weight: np.ndarray


class Grid(NamedTuple):
    current: np.ndarray
    clock: np.ndarray
    age: np.ndarray
    future: np.ndarray
    weight: np.ndarray


def archive_name(table: str, year: int) -> str:
    sep = "_" if year in (2016, 2017) else "-"
    return f"atus{table}{sep}{year}.zip"


def files(
    directory: Path, download: bool, years: tuple[int, ...] = (*TRAIN, TEST)
) -> None:
    """Optionally retrieve pinned public files. Never overwrite a mismatched archive."""
    if download:
        directory.mkdir(parents=True, exist_ok=True)
    for year in years:
        if any(
            archive_name(table, year) not in SHA256 for table in ("act", "rost", "resp")
        ):
            raise ValueError(f"Unpinned release {year}")
    for name, expected in SHA256.items():
        if int(Path(name).stem[-4:]) not in years:
            continue
        path = directory / name
        if path.is_file():
            data = path.read_bytes()
        elif download:
            with urllib.request.urlopen(BASE + name, timeout=90) as response:
                data = response.read()
        else:
            raise FileNotFoundError(path)
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f"Release has changed: {name}")
        if not path.exists():
            with path.open("xb") as out:
                out.write(data)


def rows(directory: Path, year: int, table: str) -> Iterator[dict[str, str]]:
    member = f"atus{table}_{year}.dat"
    if year == 2016:
        member = f"atus{table}_{year}/{member}"
    with (
        ZipFile(directory / archive_name(table, year)) as archive,
        archive.open(member) as stream,
        io.TextIOWrapper(stream, encoding="ascii", newline="") as text,
    ):
        yield from csv.DictReader(text)


def category(code: str, where: str) -> int:
    code = code.zfill(6)
    if code == "010101":
        return 0  # location was not asked
    if where == "1":
        if code.startswith("1101"):
            return 1
        if code.startswith("02"):
            return 2
        if code.startswith(("05", "06")):
            return 3
        if code.startswith("12"):
            return 4
        if code.startswith("1301"):
            return 5
    return 6


def minutes(group: Iterator[dict[str, str]]) -> np.ndarray | None:
    day = np.empty(1440, dtype=np.uint8)
    previous = 0
    for i, r in enumerate(group, 1):
        stop = int(r["TUCUMDUR24"])
        if (
            int(r["TUACTIVITY_N"]) != i
            or stop > 1440
            or stop < previous
            or stop - previous != int(r["TUACTDUR24"])
        ):
            return None
        day[previous:stop] = category(r["TRCODE"], r["TEWHERE"])
        previous = stop
    return day if previous == 1440 else None


def read(directory: Path, year: int) -> tuple[Diaries, dict]:
    respondents = {
        r["TUCASEID"]: (r["TULINENO"], int(r["TUDIARYDAY"]), float(r["TUFINLWGT"]))
        for r in rows(directory, year, "resp")
    }
    ages = {}
    for r in rows(directory, year, "rost"):
        key = r["TUCASEID"]
        if key in respondents and r["TULINENO"] == respondents[key][0]:
            if key in ages:
                raise ValueError("Duplicate roster line")
            ages[key] = int(r["TEAGE"])
    eligible = {
        k
        for k, (line, d, w) in respondents.items()
        if ages.get(k, -1) >= 18 and 1 <= d <= 7 and np.isfinite(w) and w > 0
    }
    days = []
    weekend = []
    weights = []
    used = set()
    for key, group in itertools.groupby(
        rows(directory, year, "act"), lambda r: r["TUCASEID"]
    ):
        if key not in eligible:
            continue
        if key in used:
            raise ValueError("Non-contiguous diary")
        used.add(key)
        day = minutes(group)
        if day is None:
            continue
        days.append(day)
        _, d, w = respondents[key]
        weekend.append(d in (1, 7))
        weights.append(w)
    if not days:
        raise ValueError("No complete adult diaries")
    report = {
        "year": year,
        "respondents": len(respondents),
        "ineligible": len(respondents) - len(eligible),
        "incomplete": len(eligible) - len(days),
        "diaries": len(days),
        "weekend": sum(weekend),
        "origins": len(days) * SLOTS,
    }
    weight = np.asarray(weights, dtype=np.float64)
    return Diaries(np.stack(days), np.array(weekend), weight / weight.mean()), report


def grid(diaries: Diaries, offset: int = 0) -> Grid:
    """A change at the origin is observable. The future duration is never a feature."""
    return with_history(diaries, offset)[0]


def with_history(diaries: Diaries, offset: int = 0) -> tuple[Grid, np.ndarray]:
    """Return the grid and last distinct class. N denotes no observed onset."""
    g, prior, _ = with_spells(diaries, offset)
    return g, prior


def with_spells(
    diaries: Diaries, offset: int = 0
) -> tuple[Grid, np.ndarray, np.ndarray]:
    """Minutes in the last completed spell, or zero without two observed boundaries."""
    if not 0 <= offset < 15:
        raise ValueError("Grid offset")
    activity, weekend, weight = diaries
    slot = np.arange(SLOTS, dtype=np.int32)
    at = slot * 15 + offset
    clock = slot[None, :] + SLOTS * weekend[:, None].astype(np.int32)
    current = activity[:, at]
    age = np.empty_like(current)
    prior = np.full(current.shape, N, dtype=np.uint8)
    length = np.zeros(current.shape, dtype=np.int16)
    for i, row in enumerate(activity):
        changes = np.flatnonzero(row[1:] != row[:-1]) + 1
        history = np.searchsorted(changes, at, side="right")
        previous = np.r_[0, changes][history]
        seen = history > 0
        prior[i, seen] = row[previous[seen] - 1]
        complete = history >= 2
        length[i, complete] = previous[complete] - changes[history[complete] - 2]
        age[i] = np.where(
            history == 0,
            BINS - 1,
            np.searchsorted(ELAPSED, at - previous, side="right"),
        )
    return Grid(current, clock, age, activity[:, at + 15], weight), prior, length
