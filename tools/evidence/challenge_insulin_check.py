"""Recompute log-history attribution and six fits with the standard library."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from statistics import fmean

if __package__:
    from . import challenge_check as c
else:
    import challenge_check as c

KEYS = ("level", "rise", "late")


def load(name):
    return json.loads((c.HERE / f"challenge_{name}.json").read_bytes())


def basis(row):
    u, v, w = (math.log1p(row[k]) - math.log(11) for k in (1, 3, 5))
    return {"level": (u + v + w) / 3, "rise": (v + w) / 2 - u, "late": w - v}


def close(x, y):
    if not abs(x - y) < 1e-7:
        raise ArithmeticError(f"Independent check failed {x} and {y}")


def direct(row, key, weights):
    g, _i, g1, i1, g2, i2 = row[:6]
    features = [40, g - 100, g1 - g, g2 - g]
    if key == "ratio":
        features.append(40 * math.log(i2 / i1))
    else:
        for name, v in basis(row).items():
            if key in (name, "all"):
                features.append(40 * v)
    pred = g + sum(w * x for w, x in zip(weights, features, strict=True))
    return max(0, pred)


def check(rows):
    fits = load("insulin_fit")["models"]
    result = load("insulin_results")
    weights = load("fit")["main"]["full"]["weights"]
    for key, fit in fits.items():
        err = fmean(abs(r[8] - direct(r, key, fit["weights"])) for r in rows)
        close(err, result["direct"][key]["mae"])
    cells = {}
    people = list(map(basis, rows))
    for entry in result["exchange"]["subsets"]:
        inputs = 0
        active = frozenset(entry["keep"])
        errors = []
        for j, row in enumerate(rows):
            for k, _ in enumerate(rows):
                if j == k:
                    continue
                l, r, t = (people[j if v in active else k][v] for v in KEYS)
                x = row[:6]
                for idx, z in enumerate(
                    [l - 2 * r / 3, l + r / 3 - t / 2, l + r / 3 + t / 2]
                ):
                    lab = math.expm1(math.log(11) + z)
                    inputs += int(lab < 0)
                    x[1 + idx * 2] = max(lab, 0)
                errors.append(abs(c.run(weights, x) - row[8]))
        cells[active] = fmean(errors)
        close(inputs, entry["negative_inputs"])
        close(cells[active], entry["mae"])
    for k in KEYS:
        gain = sum(
            (value - cells[kept | {k}]) / (6 if len(kept) == 1 else 3)
            for kept, value in cells.items()
            if k not in kept
        )
        close(gain, result["exchange"]["allocations"][k]["gain"])
    print(
        len(fits),
        "fits and",
        len(cells) * len(rows) * (len(rows) - 1),
        "directed pair forecasts verified",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    check(c.read(args.folder / "SUGAR incretin metadata.xlsx"))
