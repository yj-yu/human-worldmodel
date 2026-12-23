"""Package the original Seoul holdout as consecutive hourly city aggregates.

This exports monitor summaries, not household measurements. See
OUTDOOR_INTERVAL.md for the inclusion rule and CC BY 4.0 attribution.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from . import room_air_data as air
else:
    import room_air_data as air

FIT_SHA = "a6f7c71f0646a1c0faf160ef9857b5a2d0849f9e8ca5f078f5391eeb7633a281"
ASSET = air.ASSET.with_name("hwm_home_ranges_data.js")
FIT = Path(__file__).with_name("outdoor_interval_results.json")
LICENSE = (
    "/* Derived hourly summaries. Kim, Park, Seo, Jeon & Sung (2026). "
    "DOI 10.17632/3nh4pb398r.2. creativecommons.org/licenses/by/4.0/ "
    "See tools/evidence/OUTDOOR_INTERVAL.md. */\n"
)
PREFIX = "(globalThis.HWMStudio ||= {}).HomeRangesData = "


def groups(table):
    # Preserve gaps and year boundaries even at midnight. The first two hours
    # of each run supply history for its first eligible target.
    runs = []
    for t in sorted(x for x in table if 2020 <= x.year <= 2023):
        if not runs or runs[-1][-1] + air.HOUR != t or t.year != runs[-1][-1].year:
            runs.append([])
        runs[-1].append(t)
    result = []
    for run in runs:
        if len(run) < 3:
            continue
        row = [run[0].isoformat(timespec="hours")]
        for at in run:
            v = table[at]
            row.extend((round(v.mean * 100), v.stations, round(v.spread * 100)))
        result.append(row)
    return result


def build(path):
    raw = FIT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != FIT_SHA:
        raise ValueError("Review the interval fit before changing the game")
    fit = json.loads(raw)
    (csv,) = air.verified(path, air.SEOUL)
    runs = groups(air.seoul_hours(csv)[0])
    n = sum((len(row) - 1) // 3 - 2 for row in runs)
    if n != fit["seoul"]["n"]:
        raise ValueError("Holdout size changed")
    data = {"model": fit["models"]["spread"], "runs": runs}
    return (
        LICENSE
        + PREFIX
        + json.dumps(data, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.download:
        air.download(args.directory, air.SEOUL)
    result = build(args.directory / f"{air.SEOUL}-v2.zip")
    air.write_or_check(ASSET, result, args.check)


if __name__ == "__main__":
    main()
