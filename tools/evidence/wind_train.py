"""Fit paired steady-state responses to signed relative airflow.

Reproduces WIND_PROTOCOL.md. Derived from Luciano et al., 2026, Figshare v2
(10.6084/m9.figshare.30627491.v2, CC BY 4.0 per DataCite). Only group-level
fits and diagnostics leave the local data directory.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
import urllib.request
from collections import defaultdict
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

DIRECTORY = Path(__file__).resolve().parent
MODEL = DIRECTORY / "wind_fit.json"
GAITS = {"walk": 1.5, "run": 4.0}
SIGNALS = {
    "cost": "C",
    "drag": "D",
    "stride": "stride frequency",
    "duty": "duty factor",
}
UNITS = {"cost": "J/kg/m", "drag": "N/kg", "stride": "Hz", "duty": "fraction"}
SIDES = ("front", "back", "symmetric")
DIRECTIONS = ("front", "back")
MILAN = "10.6084/m9.figshare.30627491.v2"
LOUGHBOROUGH = "10.17028/rd.lboro.25895398.v1"
FILES = {
    MILAN: (
        "Dataset.xlsx",
        59577293,
        "bf8cfccc1cf5ed0e947021276386cfc68405a6ebcb955fae4fcb8374ca84dfaf",
    ),
    LOUGHBOROUGH: (
        "Final Windstudy datafiles 24052024.xlsx",
        46519981,
        "10dcf0649b3bf6f9f12be95ad998a4001f347b9ecca0f59c18448454e5968bb8",
    ),
}
EQUIVALENT = 20.5  # J/mL of oxygen, matching the heat budget in hwm_dynamics.js


def read_file(root, key, download=False):
    name, remote, wanted = FILES[key]
    path = Path(root) / name
    missing = not path.exists()
    if missing and download:
        if path.resolve().is_relative_to(DIRECTORY.parents[1]):
            raise ValueError("Use a research data directory outside this repository")
        url = f"https://ndownloader.figshare.com/files/{remote}"
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read(1 << 20)
    else:
        data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != wanted:
        raise ValueError(f"Expected the published version of {name}")
    if missing:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as out:
            out.write(data)
    return data


def workbook(root, key, download=False):
    from openpyxl import load_workbook

    return load_workbook(
        BytesIO(read_file(root, key, download)), read_only=True, data_only=True
    )


def finite(v):
    return type(v) in (float, int) and math.isfinite(v)


@dataclass(frozen=True)
class Contrast:
    person: int | str
    wind: float
    change: float


def development(rows):
    """Contrast each first-sheet measure with the same person's zero exposure."""
    fields = list(next(rows))
    next(rows)  # unit labels
    values = defaultdict(dict)
    for cells in rows:
        row = dict(zip(fields, cells, strict=True))
        gait = {"W": "walk", "R": "run"}[row["gait"]]
        person, wind = row["id"], row["U"]
        if row["s"] != GAITS[gait] or not finite(wind):
            raise ValueError("Unexpected development condition")
        group = values[(gait, person)]
        if wind in group:
            raise ValueError("Duplicate wind trial")
        group[wind] = row
    answer = {g: {s: [] for s in SIGNALS} for g in GAITS}
    for (gait, who), trials in values.items():
        for key, col in SIGNALS.items():
            base = 0 if key == "drag" else trials[0][col]
            if not finite(base):
                continue
            for u, row in trials.items():
                if u != 0 and finite(row[col]):
                    answer[gait][key].append(Contrast(who, u, row[col] - base))
    return answer


def signed_square(wind, side):
    if side == "front" and wind > 0:
        return wind**2
    if side == "back" and wind < 0:
        return wind**2
    if side == "symmetric":
        return wind * abs(wind)
    return 0


def contributions(values, side):
    """Per-person mean x*y, x*x. Repeats in a bootstrap must keep multiplicity."""
    by_person = defaultdict(list)
    for c in values:
        x = signed_square(c.wind, side)
        if x:
            by_person[c.person].append((x * c.change, x * x))
    return {
        person: tuple(map(statistics.fmean, zip(*xy, strict=True)))
        for person, xy in by_person.items()
    }


def slope(pairs):
    products, squares = zip(*pairs, strict=True)
    return math.fsum(products) / math.fsum(squares)


def fit(values):
    return {side: slope(contributions(values, side).values()) for side in SIDES}


def response(wind, coefficients, symmetric=False):
    if symmetric:
        return wind * abs(wind) * coefficients["symmetric"]
    return wind**2 * coefficients["front" if wind >= 0 else "back"]


def oxygen(wind, belt_m_s, coefficients, symmetric=False, equivalent=EQUIVALENT):
    if (
        not all(map(finite, (wind, belt_m_s, equivalent)))
        or belt_m_s <= 0
        or equivalent <= 0
    ):
        raise ValueError("Invalid speed or oxygen energy equivalent")
    return response(wind, coefficients, symmetric) * belt_m_s * 60 / equivalent


def leave_one_out(values):
    scores = defaultdict(list)
    for person in sorted({sample.person for sample in values}):
        c = fit([r for r in values if r.person != person])
        held = [r for r in values if r.person == person]
        for method in ("directed", "ignored", "symmetric"):
            errors = [
                (
                    0
                    if method == "ignored"
                    else response(r.wind, c, method == "symmetric")
                )
                - r.change
                for r in held
            ]
            scores[method].append(
                (statistics.fmean(map(abs, errors)), statistics.fmean(errors))
            )
    return {
        k: dict(
            zip(
                ("mae", "bias"),
                map(statistics.fmean, zip(*v, strict=True)),
                strict=True,
            )
        )
        for k, v in scores.items()
    }


def signal_fit(values, unit):
    observed = defaultdict(list)
    for v in values:
        observed[v.wind].append(v.change)
    return {
        "unit": unit,
        "people": len({r.person for r in values}),
        "contrasts": len(values),
        "coefficients": fit(values),
        "held_out": leave_one_out(values),
        "observed": [
            {
                "wind": k,
                "n": len(v),
                "mean": statistics.fmean(v),
                "sd": statistics.stdev(v),
            }
            for k, v in sorted(observed.items())
        ],
    }


def train(data):
    return {
        "doi": MILAN,
        "digest": FILES[MILAN][2],
        "license": "CC BY 4.0",
        "credit": "Luciano et al., 2026. Fitted changes and held-out errors from Figshare v2.",
        "belt_m_s": GAITS,
        "joules_per_ml": EQUIVALENT,
        "gaits": {
            g: {k: signal_fit(data[g][k], UNITS[k]) for k in SIGNALS} for g in GAITS
        },
    }


def canonical(obj):
    def stable(x):
        if isinstance(x, dict):
            return {k: stable(v) for k, v in x.items()}
        if isinstance(x, (list, tuple)):
            return list(map(stable, x))
        if isinstance(x, float):
            return round(x, 12)
        return x

    return (
        json.dumps(
            stable(obj), sort_keys=True, allow_nan=False, indent=2, ensure_ascii=False
        )
        + "\n"
    )


def load_development(root, download=False):
    book = workbook(root, MILAN, download)
    try:
        return development(book["Variable wind speed"].values)
    finally:
        book.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument(
        "--download", action="store_true", help="Fetch the CC BY 4.0 source if absent"
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = train(load_development(args.directory, args.download))
    text = canonical(result)
    if args.check:
        if MODEL.read_text(encoding="utf-8") != text:
            raise SystemExit("Wind fit does not reproduce")
    else:
        MODEL.write_text(text, encoding="utf-8")
    print("Wind fit", hashlib.sha256(text.encode()).hexdigest())
    for gait, signals in result["gaits"].items():
        for key, item in signals.items():
            print(
                gait,
                key,
                item["contrasts"],
                "/".join(
                    str(round(item["held_out"][m]["mae"], 5))
                    for m in ("ignored", "symmetric", "directed")
                ),
                item["unit"],
            )


if __name__ == "__main__":
    main()
