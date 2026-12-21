"""Second implementation on the rounded UTF-16 release, standard library only.

Read the text export by original file offsets. Recompute using native loops
and an explicit 2x2 inverse. No numerical routines from the main pipeline.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
from statistics import fmean

HERE = Path(__file__).resolve().parent
TEXT = "bd9bda69bbc99229a167091627bd66a6c8139b5a89dddec7a3ad7416822d477f"
SCALE = (20, 40, 6)
CENTER = (90, 10, 10)


def selected(path):
    if (
        path.resolve().is_relative_to(HERE.parents[1])
        or hashlib.sha256(path.read_bytes()).hexdigest() != TEXT
    ):
        raise ValueError("Expected the verified original text file outside Git")
    with path.open(encoding="utf-16") as f:
        lines = csv.reader(f, delimiter="\t")
        keys = next(lines)
        if [keys[j] for j in (158, 168, 163, 173)] != [
            "Glukose0",
            "PreINS0",
            "postGlukose0",
            "PostINS0",
        ]:
            raise ValueError("Columns changed")
        visits = []
        for row in lines:
            fields = [
                row[base + step]
                for base in (158, 163)
                for step in (0, 10, 2, 12, 4, 14)
            ]
            if "#NULL!" not in fields:
                v = [float(x.replace(",", ".")) for x in fields]
                visits.append((v[:6], v[6:]))
    if len(visits) != 23:
        raise ValueError("Unknown sample")
    return visits


def read_coefficients():
    w = json.loads((HERE / "humet_observer_fit.json").read_bytes())["models"][
        "trajectory"
    ]["weights"]
    p = json.loads((HERE / "humet_observer_moments.json").read_bytes())["trajectory"]
    xtx = p["xx"]
    a, b, d = 1 + xtx[0][0], xtx[0][1], 1 + xtx[1][1]
    x, y = [row[0] for row in p["xy"]]
    det = a * d - b * b
    return w, ((d * x - b * y) / det, (a * y - b * x) / det)


def glucose(w, k, source):
    g0, i0, g1, i1 = source

    def advance(level, h):
        state = [(v - c) / s for v, c, s in zip(level, CENTER, SCALE, strict=True)]
        return [
            w[0][q]
            + sum(a * w[r + 1][q] for r, a in enumerate(state))
            + w[6][q] * (0.2**h)
            + w[7][q] * (0.7**h)
            for q in range(3)
        ]

    one = advance([g0 * 18.0156, i0, 9.46], 0)
    first = [max(0, c + s * z) for c, s, z in zip(CENTER, SCALE, one, strict=True)]
    two = advance(first, 1)[0]
    correction = (g1 * 18.0156 - first[0]) / 20 * k[0] + (i1 - first[1]) / 40 * k[1]
    return max(0, 90 + 20 * (two + correction))


def inspect(rows):
    w, k = read_coefficients()
    forecast = [glucose(w, k, b[:4]) - glucose(w, k, a[:4]) for a, b in rows]
    measured = [(b[4] - a[4]) * 18.0156 for a, b in rows]

    def score(keep):
        own = fmean(abs(measured[i] - forecast[i]) for i in keep)
        rest = fmean(
            abs(measured[i] - forecast[j]) for i in keep for j in keep if i != j
        )
        return own, rest, rest - own

    n = len(rows)
    observed, unmatched, delta = score(range(n))
    leave = [score([j for j in range(n) if i != j])[2] for i in range(n)]
    se = math.sqrt((n - 1) * fmean((v - fmean(leave)) ** 2 for v in leave))
    return {"own": observed, "other": unmatched, "advantage": delta, "se": se}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    args = cli.parse_args()
    measurements = inspect(selected(args.folder / "dv47-4957.txt"))
    gold = json.loads((HERE / "humet_assignment_results.json").read_bytes())["primary"]
    print("Rounded export", measurements)
    if any(abs(gold[key] - v) > 0.02 for key, v in measurements.items()):
        raise SystemExit("Errors differ across source formats")
