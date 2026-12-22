"""Prepare chronological, half-hourly HouseZero forecasts in one release."""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pandas as pd

if __package__:
    from .window_sources import file_for
else:
    from window_sources import file_for

ZONES = (
    "1",
    "3",
    "4",
    "5",
    "11",
    "12+13",
    "15+16",
    "17",
    "21",
    "22+23",
    "24",
    "25+26+27",
    "31",
    "32",
    "33",
)
SITE = "America/New_York"


def ordered(df: pd.DataFrame) -> pd.DataFrame:
    # The second release interleaves the two 01:00 hours in some files.
    # Sort on instants, require a complete grid, then use local clock labels.
    stamp = pd.to_datetime(df.pop("Timestamp"), utc=True, errors="raise")
    table = df.set_index(stamp).sort_index()
    if not (table.index.to_series().diff().iloc[1:] == pd.Timedelta(minutes=1)).all():
        raise ValueError("Duplicate or missing building timestamp")
    return table


def windows(df: pd.DataFrame, zone: str) -> np.ndarray:
    ids = zone.split("+")
    matched = []
    seen = set()
    for name in df.columns:
        m = re.fullmatch(r"Z(\d+)_(?:East|West|North|South) \(%\)", name)
        if m and m[1] in ids:
            matched.append(name)
            seen.add(m[1])
    if seen != set(ids):
        raise ValueError(f"Missing facade for zone {zone}")
    cells = df[matched].to_numpy(dtype=float)
    return np.where((cells >= 0) & (cells <= 100), cells, np.nan).mean(axis=1) / 100


def paired(co2: pd.DataFrame, opening: pd.DataFrame, weather: pd.DataFrame):
    idx = co2.index
    if not opening.index.equals(idx) or not weather.index.equals(idx):
        raise ValueError("Different timestamps in the same release")
    clock = idx.tz_convert(SITE)
    k = np.arange(len(idx))
    k = k[(k >= 15) & (k + 30 < len(idx)) & (clock.minute % 30 == 0)]
    current = clock[k]
    if [s.split("_")[0] for s in co2.columns] != ["Z" + s for s in ZONES]:
        raise ValueError("Unexpected zone order")
    wind = weather["Wind_speed (m_s)"].to_numpy()[k]
    temp = (weather["Outdoor_air_temp (°F)"].to_numpy()[k] - 32) * 5 / 9
    rain = weather["Rain (Boolean)"].to_numpy()[k]
    day = (
        current.tz_localize(None).normalize() - clock[0].tz_localize(None).normalize()
    ).days
    base = {
        "hour": current.hour + current.minute / 60,
        "day": day,
        "month": current.month,
        "weekend": (current.day_of_week >= 5).astype(int),
        "season": current.day_of_year,
        "wind": wind,
        "temperature": temp,
        "rain": rain,
    }
    rows = []
    for code, zone in enumerate(ZONES):
        concentration = co2.iloc[:, code].to_numpy()
        observed = [concentration[k + t] for t in (-15, -5, 0, 30)]
        win = windows(opening.iloc[k], zone)
        valid = np.isfinite([*observed, temp, wind, win, rain]).all(axis=0)
        valid &= (np.min(observed, axis=0) > 0) & (wind >= 0) & np.isin(rain, [0, 1])
        old, recent, now, target = observed
        table = pd.DataFrame(
            {
                **base,
                "zone": code,
                "window": win,
                "now": now,
                "delta5": now - recent,
                "delta15": now - old,
                "target": target,
            },
            index=idx[k],
        )
        rows.append(table.loc[valid])
    return pd.concat(rows), pd.Series(1, index=current).groupby(current.month).sum()


def load(root: Path, year: int, download: bool):
    def read(key):
        fields = (
            ["Timestamp", "Outdoor_air_temp (°F)", "Wind_speed (m_s)", "Rain (Boolean)"]
            if key == "Weather_station"
            else None
        )
        frame = ordered(
            pd.read_csv(file_for(root, year, key, download), usecols=fields)
        )
        expected = pd.Timestamp(year=year, month=6, day=1, tz=SITE)
        if len(frame) != 525600 or frame.index[0] != expected:
            raise ValueError(f"Unexpected interval for {year}")
        return frame

    return paired(read("Zone_CO2"), read("Zone_window"), read("Weather_station"))
