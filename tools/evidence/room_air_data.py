"""Build city-level outdoor particle scenarios and read two independent homes.

Only aggregate outdoor means and the counts behind them enter the browser.
Both sources are CC BY 4.0. See ROOM_AIR.md for attribution and decisions.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import statistics
import subprocess
import zipfile
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parents[2]
ASSET = ROOT / "src/human_worldmodel/studio3d/assets/hwm_home_outdoor.js"
REPORT = Path(__file__).with_name("room_air_coverage.json")
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)
SEOUL = "3nh4pb398r"
TEXAS = "yk2pz4hcb5"
CHECKSUMS = {
    SEOUL: {
        "final_data.csv": "b138962f34cac5af5206a9cada6af5e3f186a5faafa293561b709f4e0fa22e5c"
    },
    TEXAS: {
        "Home1_Weslaco_Indoor_Outdoor_updated.csv": "1997b351f64d4abd3e2d76863947a5b6f6496168ef57546a369577c3fa36398e",
        "Home2_Mission_Indoor_Outdoor_updated.csv": "d09e7e44d2a528737d7577dc85f52fc219f7d61334160d4444c1dc8cf9e82ee0",
    },
}


def verified(archive: Path | io.BytesIO, source: str) -> list[bytes]:
    """Read named members in a fixed order, independent of zip metadata."""
    result = []
    with zipfile.ZipFile(archive) as z:
        for key, digest in CHECKSUMS[source].items():
            items = [m for m in z.infolist() if Path(m.filename).name == key]
            if len(items) != 1 or items[0].file_size > 70_000_000:
                raise ValueError(f"Unexpected member for {key}")
            raw = z.read(items[0])
            if hashlib.sha256(raw).hexdigest() != digest:
                raise ValueError(f"Unexpected SHA-256 for {key}")
            result.append(raw)
    return result


def download(folder: Path, source: str) -> Path:
    """Use Mendeley Data's versioned Download All link. Keep archives private."""
    if folder.resolve().is_relative_to(ROOT):
        raise ValueError("Select a data folder outside the repository")
    folder.mkdir(parents=True, exist_ok=True)
    archive = folder / f"{source}-v2.zip"
    if archive.exists():
        verified(archive, source)
        return archive
    url = f"https://data.mendeley.com/public-api/zip/{source}/download/2"
    body = subprocess.run(
        [
            "curl",
            "--fail",
            "--location",
            "--silent",
            "--show-error",
            "--proto",
            "=https",
            "--max-time",
            "120",
            "--max-filesize",
            "32000000",
            url,
        ],
        stdout=subprocess.PIPE,
        check=True,
    ).stdout
    verified(io.BytesIO(body), source)
    with archive.open("xb") as f:
        f.write(body)
    return archive


class StationHour(NamedTuple):
    mean: float
    stations: int
    spread: float


def summarize(values: list[float]) -> StationHour:
    """Equal station weights. Keep the released two-decimal precision."""
    return StationHour(
        round(statistics.mean(values), 2),
        len(values),
        round(statistics.pstdev(values), 2),
    )


def seoul_hours(raw: bytes) -> tuple[dict[datetime, StationHour], dict]:
    """Use PM25 directly, never Fine_PM, and never fill missing hours."""
    readings = defaultdict(dict)
    published = {}
    districts = set()
    count = inversions = misnamed = 0
    for row in csv.DictReader(io.TextIOWrapper(io.BytesIO(raw), encoding="utf-8-sig")):
        t = datetime.fromisoformat(row["datetime"])
        region = row["region"]
        if (
            t.minute
            or t.second
            or t.microsecond
            or t.hour != int(row["hour"])
            or not region
            or region in readings[t]
        ):
            raise ValueError("Repeated or invalid district-hour")
        fine, total = float(row["PM25"]), float(row["PM10"])
        if not (0 <= fine < math.inf and 0 <= total < math.inf):
            raise ValueError("Invalid station value")
        if not math.isclose(float(row["Fine_PM"]), total - fine, abs_tol=1e-6):
            raise ValueError("Unexpected change in the derived column")
        mean = float(row["PM25_mean"])
        if published.setdefault(t, mean) != mean:
            raise ValueError("Mismatched city mean across stations")
        count += 1
        districts.add(region)
        misnamed += float(row["Fine_PM"]) != fine
        inversions += fine > total
        readings[t][region] = (fine, total)

    hourly = {}
    for t, pairs in readings.items():
        avg = statistics.mean(fine for fine, _ in pairs.values())
        if not math.isclose(avg, published[t], abs_tol=1e-6):
            raise ValueError("Cannot reproduce the source PM25_mean")
        valid = [fine for fine, total in pairs.values() if fine <= total]
        if len(valid) >= 20:
            hourly[t] = summarize(valid)

    days = sorted({t.date() for t in readings})
    coverage = {
        "doi": f"10.17632/{SEOUL}.2",
        "source_rows": count,
        "source_districts": len(districts),
        "source_timestamps": len(readings),
        "source_dates": len(days),
        "verified_city_means": len(published),
        "derived_column_differs_from_pm25": misnamed,
        "pm25_above_pm10_excluded": inversions,
        "hours_with_at_least_20_districts": len(hourly),
    }
    return hourly, coverage


def build_outdoor(raw: bytes) -> tuple[dict, dict]:
    hourly, coverage = seoul_hours(raw)
    days = sorted({t.date() for t in hourly})
    complete = {}
    for day in days:
        hours = [
            datetime.combine(day, datetime.min.time()) + h * HOUR for h in range(24)
        ]
        if all(t in hourly for t in hours):
            complete[day] = [hourly[t] for t in hours]
    series = {}
    for day, current in complete.items():
        if day + DAY in complete:
            pair = current + complete[day + DAY]
            series[day.isoformat()] = {
                "levels": [hour.mean for hour in pair],
                "stations": [hour.stations for hour in pair],
            }
    coverage.update(
        {
            "complete_days": len(complete),
            "pairs": len(series),
            "starts": list(series),
        }
    )
    return series, coverage


def render(series: dict) -> str:
    data = json.dumps(series, separators=(",", ":"), allow_nan=False)
    return (
        "/* Hourly PM2.5 means and station counts. Modified from Kim et al., "
        "DOI 10.17632/3nh4pb398r.2 (CC BY 4.0). See tools/evidence/ROOM_AIR.md. */\n"
        "(globalThis.HWMStudio ||= {}).HomeOutdoor = " + data + ";\n"
    )


def home_hours(raw: bytes) -> tuple[dict[datetime, float], dict[datetime, float]]:
    """Two side-by-side tables have different offsets across the files."""
    rows = csv.reader(io.TextIOWrapper(io.BytesIO(raw), encoding="utf-8-sig"))
    top = next(rows)
    labels = next(rows)
    cols = [i for i, s in enumerate(labels) if s.strip() == "Barkjohn_Corrected PM2.5"]
    if len(cols) != 2 or [top[i - 4].strip() for i in cols] != [
        "1-hour Average_Indoor",
        "1-hour Average_Outdoor",
    ]:
        raise ValueError("Unexpected hourly tables")
    series = ({}, {})
    for row in rows:
        for i, table in zip(cols, series, strict=True):
            stamp, reading = row[i - 4].strip(), row[i].strip()
            if not stamp and not reading:
                continue
            hour = datetime.strptime(stamp, "%m/%d/%Y %H:%M")
            if hour.minute or hour in table:
                raise ValueError("Unexpected timestamp")
            table[hour] = float(reading) if reading else math.nan
    return series


def write_or_check(path: Path, value: str, check: bool):
    if check:
        if path.read_text(encoding="utf-8") != value:
            raise ValueError(f"Stale output: {path.name}")
    else:
        path.write_text(value, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.download:
        for source in CHECKSUMS:
            download(args.directory, source)
    (raw,) = verified(args.directory / f"{SEOUL}-v2.zip", SEOUL)
    series, report = build_outdoor(raw)
    write_or_check(ASSET, render(series), args.check)
    write_or_check(REPORT, json.dumps(report, indent=2) + "\n", args.check)
    print(
        f"{len(series)} outdoor scenarios from {report['source_timestamps']} distinct hours"
    )


if __name__ == "__main__":
    main()
