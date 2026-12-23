"""Test frozen Seoul PM2.5 intervals against the 2024 AirKorea calendar.

Only the three multipliers may be updated, using January slots. See
OUTDOOR_CALENDAR_PROTOCOL.md for the advance plan and selection rules.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import timedelta
from pathlib import Path

import numpy as np

if __package__:
    from . import outdoor_calendar_data as data
    from . import outdoor_interval as first
    from . import room_air_data as air
else:
    import outdoor_calendar_data as data
    import outdoor_interval as first
    import room_air_data as air

OUTPUT = Path(__file__).with_name("outdoor_calendar_results.json")
FROZEN_SHA = "a6f7c71f0646a1c0faf160ef9857b5a2d0849f9e8ca5f078f5391eeb7633a281"
SEED = 76316


def read_models(path: Path = first.OUTPUT) -> list[first.Model]:
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != FROZEN_SHA:
        raise ValueError("Unexpected original model file")
    rows = json.loads(raw)["models"]
    return [
        first.Model(k, np.asarray(rows[k]["beta"]), rows[k]["multiplier"])
        for k in first.METHODS
    ]


def partition(table):
    if any(t < data.START or t >= data.END for t in table):
        raise ValueError("Expected 2024 only")
    # Split the measurements before constructing triples. Even the two
    # morning targets of 1 February must not straddle the boundary.
    jan = {t: v for t, v in table.items() if t < data.CUT}
    later = {t: v for t, v in table.items() if t >= data.CUT}
    return first.triples(jan, 25), first.triples(later, 25)


def months(samples: first.Triples):
    return np.array(
        [(first.MONDAY + timedelta(days=int(x))).month for x in samples.day]
    )


def describe(samples, frozen, updated=()):
    summary = {
        "n": len(samples.day),
        "target_days": int(np.unique(samples.day).size),
        "mae": float(samples.errors().mean()),
    }
    losses = {}
    for key, models in (("original", frozen), ("january", updated)):
        if models:
            summary[key], losses[key] = first.evaluate_methods(samples, models)
    return summary, losses


def contrast(samples, delta):
    days, totals, _ = first.by_group(samples.day, delta)
    return {
        "difference": float(delta.mean()),
        "wins_days": int(np.sum(totals < 0)),
        "win_fraction": float(np.mean(totals < 0)),
        "tied_days": int(np.sum(totals == 0)),
        "target_days": int(days.size),
        "weekly": first.paired(samples, delta, 7, SEED),
        "longer": first.paired(samples, delta, 28, SEED + 100),
        "all_sites_n": int(samples.complete.sum()),
        "all_sites_difference": (
            float(delta[samples.complete].mean()) if samples.complete.any() else None
        ),
    }


def build(table, counts):
    frozen = read_models()
    jan, test = partition(table)
    updated = [first.calibrate(jan, m.method, m.beta) for m in frozen]
    overview, losses = describe(test, frozen, updated)
    month = months(test)
    return {
        "source": counts,
        "frozen_sha256": FROZEN_SHA,
        "nominal": 1 - first.ALPHA,
        "full_year_original": describe(first.triples(table, 25), frozen)[0],
        "calibration": {
            "n": len(jan.day),
            "target_days": int(np.unique(jan.day).size),
            "multipliers": {m.method: m.multiplier for m in updated},
        },
        "evaluation": overview,
        "monthly": {
            f"2024-{i:02d}": describe(test.select(month == i), frozen, updated)[0]
            for i in np.unique(month)
        },
        "january_spread_minus": {
            f"{version}_{method}": contrast(
                test, losses["january"]["spread"] - losses[version][method]
            )
            for version, method in (
                ("original", "spread"),
                ("january", "history"),
                ("january", "fixed"),
            )
        },
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    path = (
        data.download(args.directory) if args.download else args.directory / "2024.zip"
    )
    report = first.compact(build(*data.read(path, verbose=True)))
    air.write_or_check(
        OUTPUT, json.dumps(report, indent=2, allow_nan=False) + "\n", args.check
    )
    print(report["calibration"], report["evaluation"])
    print("January spread minus", report["january_spread_minus"])


if __name__ == "__main__":
    main()
