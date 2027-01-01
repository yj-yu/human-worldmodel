"""Score the archived 120-minute fits. No optimization uses late observations."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean

from . import exposure_delay as f
from . import exposure_median as v
from .exposure_train import simplify

FIT = "4a15aa40976fc314aee05662a613befa9e4e2418"
HASH = "21e0eb8ae63cb4a3c350cbc2e42340378098c0b63e796e240ec40dbb02ddf377"
OUT = Path(__file__).with_suffix(".json")
OBS = {**v.OBS, "partner": [146.0, 236.0, 298.0, 322.0, 308.0, 267.0, 230.0, 138.0]}
HOLD = "hold"
NAMES = (*f.METHODS, HOLD)


def validate(book: Path):
    """Verify only the three observed median columns in the supplementary table."""
    import openpyxl

    if hashlib.sha256(book.read_bytes()).hexdigest() != v.BOOK:
        raise ValueError("Check source revision")
    wb = openpyxl.load_workbook(book, read_only=True, data_only=True)
    try:
        a = wb["Data in FigureS3"]
        for key, num in zip(f.ARMS, (9, 106, 203), strict=True):
            if a.cell(num, 5).value.strip() != "50% real":
                raise ValueError("Check observed summary")
            vals = list(
                a.iter_rows(
                    min_row=num + 1,
                    max_row=num + 8,
                    min_col=3,
                    max_col=5,
                    values_only=True,
                )
            )
            if vals != list(zip(f.TIMES, [15] * 8, OBS[key], strict=True)):
                raise ValueError("Check time, sample or median")
    finally:
        wb.close()


def load():
    if hashlib.sha256(f.OUT.read_bytes()).hexdigest() != HASH:
        raise ValueError("Use the archived forecasts")
    table = json.loads(f.OUT.read_text())
    if table["plan"] != f.PLAN or table["times"] != list(f.TIMES):
        raise ValueError("Schedule or protocol mismatch")
    if not all(table["early"][k] == OBS[k][:5] for k in f.ARMS):
        raise ValueError("Check the conditioning window")
    return table["runs"]


def scores(obs, paths):
    result = {}
    for name, curve in paths.items():
        z = curve["samples"]
        if len(z) != 8 or z[0] != obs[0]:
            raise ValueError("Check time zero")
        errors = [x - y for x, y in zip(z, obs, strict=True)]
        result[name] = {
            "early": mean(map(abs, errors[1:5])) if name != HOLD else None,
            "mae": mean(map(abs, errors[5:])),
            "bias": mean(errors[5:]),
            "late": errors[5:],
            "final_change": z[-1] - z[0],
        }
    return result


def controls(rows, early):
    return {**rows, HOLD: {"samples": [*early, *([early[-1]] * 3)]}}


def score(cohort, curves):
    groups = {k: scores(y, controls(curves[k], y[:5])) for k, y in cohort.items()}
    pooled = {
        name: mean(u[name]["mae"] for u in groups.values())
        for name in next(iter(groups.values()))
    }
    return groups, pooled


def evaluate():
    fits = load()
    primary = {k: a["main"] for k, a in fits.items()}
    groups, pooled = score(OBS, primary)
    flags = {
        k: z[f.CHOSEN]["mae"] < min(z[f.BASE]["mae"], z[HOLD]["mae"])
        for k, z in groups.items()
    }
    flags["single_changes"] = pooled[f.CHOSEN] < min(
        pooled[n] for n in ("gamma_delay", "sustained")
    )
    flags["combined_sign"] = (
        groups["combined"][f.CHOSEN]["final_change"]
        * (OBS["combined"][-1] - OBS["combined"][0])
        > 0.0
    )
    sensitivity = {}
    for label in ("short", "long", "published", "half"):
        sensitivity[label] = score(OBS, {k: a[label] for k, a in fits.items()})
    return {
        "fit": FIT,
        "sha256": HASH,
        "observations": OBS,
        "scores": groups,
        "mae": pooled,
        "rules": flags,
        "passed": all(flags.values()),
        "sensitivity": sensitivity,
        "step_error": max(
            abs(y - x)
            for a in fits.values()
            for key in f.METHODS
            for x, y in zip(
                a["main"][key]["samples"], a["half"][key]["samples"], strict=True
            )
        ),
        "start_error": max(
            z["sse_range"]
            for u in fits.values()
            for w in u.values()
            for z in w.values()
        ),
        "balance": max(
            z["mass_error"]
            for u in fits.values()
            for w in u.values()
            for z in w.values()
        ),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--book", type=Path)
    args = parser.parse_args()
    if args.book:
        validate(args.book)
    result = evaluate()
    args.out.write_text(
        json.dumps(simplify(result, n=12), indent=2, allow_nan=False) + "\n"
    )
    print(result["rules"], result["mae"])
    print(result["step_error"], result["start_error"], result["balance"])
