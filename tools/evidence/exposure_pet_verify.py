"""Independent PET check by spatial extraction and scalar arithmetic.

Requires PyMuPDF for the optional source replay. Decode a single published
supplement locally, then reduce the scores without writing visit rows.
"""

from __future__ import annotations

import argparse
import json
import math
import statistics as st
from hashlib import sha256
from pathlib import Path


def read(path):
    if (
        sha256(path.read_bytes()).hexdigest()
        != "adc2e145e7a17507e6b4392662b1fb0adea15596e6d9792d634a2e9dac3e1354"
    ):
        raise ValueError("Unexpected supplement")
    import pymupdf

    with pymupdf.open(path) as doc:
        words = doc[4].get_text("words")
    labels = sorted(
        (y, name)
        for x, y, _, _, name, *rest in words
        if 164 < x < 220 and name in ("Baseline", "Rifampicin")
    )
    if len(labels) != 26:
        raise ValueError("Visit count")
    pairs = []
    before = None
    for y, name in labels:
        cells = sorted(
            (x, t) for x, v, _, _, t, *rest in words if 268 < x < 542 and abs(v - y) < 2
        )
        if len(cells) != 8:
            raise ValueError("Expected eight areas")
        values = tuple(None if t in ("-", "−") else float(t) for x, t in cells)
        if name == "Baseline":
            before = values
        elif before:
            pairs.append((before, values))
            before = None
        else:
            raise ValueError("Unpaired row")
    if len(pairs) != 10:
        raise ValueError("Pair count")
    return pairs


def verify(pairs, expected):
    gm = st.geometric_mean
    names = [
        "blood",
        "liver",
        "kidney",
        "spleen",
        "myocardium",
        "pancreas",
        "brain",
        "muscle",
    ]
    tested = 0
    for j, region in enumerate(names):
        errors = {}
        for i, (a, b) in enumerate(pairs):
            if a[j] is None or b[j] is None:
                continue
            others = [
                (x, y)
                for k, (x, y) in enumerate(pairs)
                if i != k and x[j] is not None and y[j] is not None
            ]
            scalar = gm(y[0] / x[0] for k, (x, y) in enumerate(pairs) if k != i)
            q = gm(y[1] / y[0] for k, (x, y) in enumerate(pairs) if k != i)
            k = q if j == 1 else a[j] / a[0]
            estimate = {
                "unchanged": a[j],
                "second_mean": gm(y[j] for x, y in others),
                "paired_change": a[j] * gm(y[j] / x[j] for x, y in others),
                "blood_change": a[j] * scalar,
                "label_budget": k * a[0] / (1 + 0.021 * (a[0] * q - a[1]) / 29.5),
            }
            if j:
                estimate.update(
                    {
                        "same_partition": b[0] * a[j] / a[0],
                        "replace_liver": k * b[0],
                        "pool_partition": gm(y[j] / y[0] for x, y in others) * b[0],
                        "change_partition": gm(
                            y[j] * x[0] / (x[j] * y[0]) for x, y in others
                        )
                        * b[0]
                        * a[j]
                        / a[0],
                    }
                )
            for key, w in estimate.items():
                errors.setdefault(key, []).append(
                    (
                        abs(b[j] - w),
                        math.log(w) - math.log(b[j]),
                        w,
                        100 * (w - a[j]) / a[j],
                        (w > a[j]) - (w < a[j]) == (b[j] > a[j]) - (b[j] < a[j]),
                    )
                )
        for key, p in errors.items():
            diffs, logdiffs, estimates, changes, directions = zip(*p, strict=True)
            result = expected[key][region]
            for field, value in [
                ("mae", st.mean(diffs)),
                ("mean", st.mean(estimates)),
                ("change_pct", st.mean(changes)),
                ("correct", sum(directions)),
                ("factor", gm(math.exp(abs(z)) for z in logdiffs)),
                ("log_bias", st.mean(logdiffs)),
            ]:
                if abs(result[field] - value) > 1e-8:
                    raise ArithmeticError((region, key, field))
                tested += 1
    return tested


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    args = parser.parse_args()
    scores = json.loads(Path(__file__).with_name("exposure_pet.json").read_text())[
        "scores"
    ]
    print("Independent aggregate checks", verify(read(args.pdf), scores))


if __name__ == "__main__":
    main()
