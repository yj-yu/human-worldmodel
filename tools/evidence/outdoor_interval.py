"""Frozen evaluation of variability across sites for PM2.5 intervals.

Run outside an application process. Raw data stay in the selected scratch
directory, and only coefficients and aggregated scores are published.
See OUTDOOR_INTERVAL_PROTOCOL.md for the time splits and primary contrast.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import subprocess
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

import numpy as np

if __package__:
    from . import room_air_data as air
else:
    import room_air_data as air

OUTPUT = Path(__file__).with_name("outdoor_interval_results.json")
UCI = "https://archive.ics.uci.edu/static/public/501/beijing+multi+site+air+quality+data.zip"
MEMBER = "PRSA2017_Data_20130301-20170228.zip"
SHA = "d1b9261c54132f04c374f762f1e5e512af19f95c95fd6bfa1e8ac7e927e3b0b8"
MONDAY = date(1970, 1, 5)
METHODS = ("fixed", "history", "spread")
ALPHA = 0.20
DRAWS = 10000


def verified_beijing(path: Path | io.BytesIO) -> bytes:
    with zipfile.ZipFile(path) as archive:
        members = [i for i in archive.infolist() if i.filename == MEMBER]
        if len(members) != 1 or members[0].file_size > 12_000_000:
            raise ValueError("Unexpected UCI multi-site archive")
        body = archive.read(members[0])
    if hashlib.sha256(body).hexdigest() != SHA:
        raise ValueError("Unexpected SHA-256 for Beijing measurements")
    return body


def download(directory: Path) -> None:
    air.download(directory, air.SEOUL)
    path = directory / "beijing.zip"
    if path.is_file():
        verified_beijing(path)
        return
    payload = subprocess.run(
        [
            "curl",
            "--fail",
            "--proto",
            "=https",
            "--silent",
            "--show-error",
            "--location",
            "--max-time",
            "120",
            "--max-filesize",
            "24000000",
            UCI,
        ],
        stdout=subprocess.PIPE,
        check=True,
    ).stdout
    verified_beijing(io.BytesIO(payload))
    with path.open("xb") as out:
        out.write(payload)


def beijing_hours(raw: bytes) -> tuple[dict[datetime, air.StationHour], dict]:
    valid = defaultdict(list)
    seen = defaultdict(set)
    counts = Counter()
    sites = set()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for name in sorted(n for n in z.namelist() if n.endswith(".csv")):
            with z.open(name) as source:
                records = csv.DictReader(io.TextIOWrapper(source, encoding="utf-8-sig"))
                for row in records:
                    stamp = datetime(
                        *(int(row[k]) for k in ("year", "month", "day", "hour"))
                    )
                    site = row["station"].strip()
                    if not site or site in seen[stamp]:
                        raise ValueError("Duplicate or missing Beijing site-hour")
                    sites.add(site)
                    seen[stamp].add(site)
                    counts["source_rows"] += 1
                    cells = [row[k].strip() for k in ("PM2.5", "PM10")]
                    if any(s in {"", "NA"} for s in cells):
                        counts["missing"] += 1
                        continue
                    fine, total = map(float, cells)
                    if not (0 <= fine < math.inf and 0 <= total < math.inf):
                        counts["invalid"] += 1
                        continue
                    if fine > total:
                        counts["inversions"] += 1
                        continue
                    valid[stamp].append(fine)
    kept = {t: air.summarize(x) for t, x in valid.items() if len(x) >= 10}
    return kept, {
        "doi": "10.24432/c5rk5g",
        "source_rows": counts["source_rows"],
        "sites": len(sites),
        "source_timestamps": len(seen),
        "missing": counts["missing"],
        "invalid": counts["invalid"],
        "pm25_above_pm10_excluded": counts["inversions"],
        "hours_with_at_least_10_sites": len(kept),
    }


@dataclass(frozen=True)
class Triples:
    """Observed consecutive triples. Only features() can enter the fit at use time."""

    year: np.ndarray
    day: np.ndarray
    mean: np.ndarray
    delta: np.ndarray
    fraction: np.ndarray
    spread: np.ndarray
    target: np.ndarray
    complete: np.ndarray

    def select(self, mask):
        return Triples(**{k: x[mask] for k, x in vars(self).items()})

    def features(self, method: str) -> np.ndarray:
        if method not in METHODS:
            raise ValueError("Unknown interval method")
        if method == "fixed":
            return np.zeros((self.mean.size, 0))
        amount = np.abs(self.delta)
        columns = [
            np.ones_like(self.mean),
            np.log1p(self.mean),
            np.log1p(amount),
            self.delta / (1 + amount),
            self.fraction,
        ]
        if method == "spread":
            columns.append(np.log1p(self.spread))
        return np.column_stack(columns)

    def errors(self):
        return np.abs(self.target - self.mean)


def triples(table: dict[datetime, air.StationHour], sites: int) -> Triples:
    values = defaultdict(list)
    for at, m in sorted(table.items()):
        back = at - air.HOUR
        ahead = at + air.HOUR
        if (
            back.year != at.year
            or at.year != ahead.year
            or back not in table
            or ahead not in table
        ):
            continue
        a = table[back]
        b = table[ahead]
        if (
            not 0
            < min(a.stations, m.stations, b.stations)
            <= max(a.stations, m.stations, b.stations)
            <= sites
        ):
            raise ValueError("Site count exceeds the reporting network")
        values["year"].append(at.year)
        values["day"].append((ahead.date() - MONDAY).days)
        values["mean"].append(m.mean)
        values["delta"].append(m.mean - a.mean)
        values["fraction"].append(m.stations / sites)
        values["spread"].append(m.spread)
        values["target"].append(b.mean)
        values["complete"].append(a.stations == m.stations == b.stations == sites)
    if not values:
        raise ValueError("No consecutive triples")
    return Triples(**{k: np.asarray(x) for k, x in values.items()})


@dataclass(frozen=True)
class Model:
    method: str
    beta: np.ndarray
    multiplier: float

    def interval(self, observations: Triples):
        radius = self.multiplier * np.exp(
            observations.features(self.method) @ self.beta
        )
        return np.maximum(0, observations.mean - radius), observations.mean + radius


def fit(training: Triples, calibration: Triples, method: str) -> Model:
    x = training.features(method)
    beta = (
        np.linalg.lstsq(x, np.log1p(training.errors()), rcond=None)[0]
        if x.shape[1]
        else np.empty(0)
    )
    return calibrate(calibration, method, beta)


def calibrate(calibration: Triples, method: str, beta: np.ndarray) -> Model:
    """Adjust the one multiplier without fitting the feature weights."""
    scale = np.exp(calibration.features(method) @ beta)
    k = math.ceil((1 - ALPHA) * (scale.size + 1))
    if k > scale.size:
        raise ValueError("Too few calibration observations")
    multiplier = float(np.partition(calibration.errors() / scale, k - 1)[k - 1])
    return Model(method, beta, multiplier)


def score(low, high, y):
    return high - low + 2 / ALPHA * (np.maximum(low - y, 0) + np.maximum(y - high, 0))


def by_group(groups, values):
    ids, slots, counts = np.unique(groups, return_inverse=True, return_counts=True)
    return ids, np.bincount(slots, weights=values), counts


def paired(
    samples: Triples, delta: np.ndarray, days: int, seed: int, draws: int = DRAWS
) -> dict:
    groups, values, counts = by_group(samples.day // days, delta)
    rng = np.random.Generator(np.random.PCG64(seed))
    # Reweight using the number of hours represented in each resample.
    simulated = np.empty(draws)
    for i in range(0, draws, 256):
        pick = rng.integers(0, len(groups), size=(min(256, draws - i), len(groups)))
        simulated[i : i + len(pick)] = np.sum(values[pick], axis=1) / np.sum(
            counts[pick], axis=1
        )
    return {
        "block_days": days,
        "blocks": len(groups),
        "seed": seed,
        "draws": draws,
        "interval": np.quantile(simulated, [0.025, 0.975]).tolist(),
    }


def evaluate_methods(samples: Triples, models: list[Model]) -> tuple[dict, dict]:
    results = {}
    losses = {}
    for model in models:
        low, high = model.interval(samples)
        y = samples.target
        misses_low = np.count_nonzero(y < low)
        misses_high = np.count_nonzero(y > high)
        loss = score(low, high, y)
        losses[model.method] = loss
        results[model.method] = {
            "score": float(loss.mean()),
            "width": float((high - low).mean()),
            "coverage": 1 - (misses_low + misses_high) / y.size,
            "below": int(misses_low),
            "above": int(misses_high),
        }
    return results, losses


def overview(samples: Triples, models: list[Model]) -> tuple[dict, np.ndarray]:
    results, losses = evaluate_methods(samples, models)
    change = losses["spread"] - losses["history"]
    days, day_change, _ = by_group(samples.day, change)
    return {
        "n": len(samples.day),
        "target_days": len(days),
        "spread_wins_days": int(np.sum(day_change < 0)),
        "tied_days": int(np.sum(day_change == 0)),
        "mae": float(samples.errors().mean()),
        "methods": results,
        "difference": float(change.mean()),
    }, change


def evaluate(samples: Triples, models: list[Model], seed: int) -> dict:
    summary, difference = overview(samples, models)
    summary["weekly"] = paired(samples, difference, 7, seed)
    summary["longer"] = paired(samples, difference, 28, seed + 100)
    summary["years"] = {
        str(year): overview(samples.select(samples.year == year), models)[0]
        for year in np.unique(samples.year)
    }
    summary["all_sites"] = (
        overview(samples.select(samples.complete), models)[0]
        if samples.complete.any()
        else None
    )
    return summary


def split(x: Triples) -> tuple[Triples, Triples, Triples]:
    return x.select(x.year == 2018), x.select(x.year == 2019), x.select(x.year >= 2020)


def run(directory: Path) -> dict:
    (raw,) = air.verified(directory / f"{air.SEOUL}-v2.zip", air.SEOUL)
    korea, kr_info = air.seoul_hours(raw)
    train, calibrate, test = split(triples(korea, 25))
    if tuple(len(x.day) for x in (train, calibrate, test)) != (2311, 957, 1237):
        raise ValueError("Unexpected Seoul split")
    models = [fit(train, calibrate, m) for m in METHODS]
    seoul = evaluate(test, models, 76314)
    china, bj_info = beijing_hours(verified_beijing(directory / "beijing.zip"))
    if bj_info["sites"] != 12 or bj_info["source_rows"] != 420768:
        raise ValueError("Unexpected Beijing network")
    transfer = triples(china, 12)
    beijing = evaluate(transfer, models, 76315)
    return {
        "target": "next labelled outdoor mean PM2.5, ug/m3",
        "nominal": 1 - ALPHA,
        "training": {
            "n": len(train.day),
            "days": len(np.unique(train.day)),
            "year": 2018,
        },
        "calibration": {
            "n": len(calibrate.day),
            "days": len(np.unique(calibrate.day)),
            "year": 2019,
        },
        "predictors": [
            "intercept",
            "log1p(mean)",
            "log1p(abs(delta))",
            "delta/(1+abs(delta))",
            "sites/network",
            "log1p(spread)",
        ],
        "models": {
            m.method: {"beta": m.beta.tolist(), "multiplier": m.multiplier}
            for m in models
        },
        "seoul": {"source": kr_info, **seoul},
        "beijing": {"source": bj_info, **beijing},
    }


def compact(result):
    # Round only the presentation tier. Keep the training coefficients
    # precise enough to reproduce browser values well below 0.01 µg/m³.
    if isinstance(result, float):
        return round(result, 10)
    if isinstance(result, list):
        return [compact(v) for v in result]
    if isinstance(result, dict):
        return {k: compact(v) for k, v in result.items()}
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.download:
        download(args.directory)
    report = compact(run(args.directory))
    air.write_or_check(
        OUTPUT, json.dumps(report, indent=2, allow_nan=False) + "\n", args.check
    )
    print(report["models"])
    for city in ("seoul", "beijing"):
        item = report[city]
        print(city, item["n"], item["target_days"], item["methods"])
        print(
            "Spread minus history", item["difference"], item["weekly"], item["longer"]
        )
        print(
            "All sites",
            item["all_sites"]
            and (item["all_sites"]["n"], item["all_sites"]["difference"]),
        )


if __name__ == "__main__":
    main()
