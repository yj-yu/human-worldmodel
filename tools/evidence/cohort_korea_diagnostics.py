"""Exploratory checks after reviewing aggregate Korean trial outcomes.

These are diagnostics, never inputs to the locked forecasts. Uses only the
published Table S3 contrasts and already archived numerical outcomes.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from math import erf, sqrt
from pathlib import Path
from statistics import mean

import numpy as np

from human_worldmodel.trials import levels

from . import cohort_korea as m
from . import cohort_korea_outcomes as data
from . import cohort_korea_score as scores
from . import cohort_korea_sources as src
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
SCORE_SHA = "288af5a2c3761ba70261f1ef1099845dce811905fff0f462f1fd12705c00bb00"
S3 = {
    "sex": (1, "Sex", "Male", "Female"),
    "bmi": (9, "BMI, kg/m2", "≥ 25", "< 25"),
    "age": (17, "Age, yr", "<65", "≥65"),
}


def read_s3(rows):
    """Pooled active minus control. Keep direct estimates, including rounding."""
    if len(rows) != 41 or rows[0] != [
        "",
        "E10 + E25",
        "Placebo",
        "E10 + E25",
        "Placebo",
    ]:
        raise ValueError("Unexpected supplementary table")
    groups = {}
    for field, (i, title, one, two) in S3.items():
        if (
            rows[i] != [title, one, "", two, ""]
            or rows[i + 1][0] != "N"
            or rows[i + 3][0] != "Week 24"
            or rows[i + 6][0] != "LS mean difference [95% CI]"
            or rows[i + 6][2::2] != ["", ""]
        ):
            raise ValueError("Unexpected Table S3 labels")
        pair = []
        for j in (1, 3):
            na, nc = map(int, rows[i + 1][j : j + 2])
            if min(na, nc) <= 0:
                raise ValueError("Both groups required")
            pair.append({"active": na, "control": nc, **data.ls_diff(rows[i + 6][j])})
        if (
            sum(x["active"] for x in pair) != 150
            or sum(x["control"] for x in pair) != 76
        ):
            raise ValueError("Unexpected group size")
        groups[field] = pair
    return groups


def extract(folder):
    table = src.supplement(folder, src.LIM).findall("{*}tbl")[2]
    return read_s3(
        [[src.cell(c) for c in tr.findall("{*}tc")] for tr in table.findall("{*}tr")]
    )


def shares(pair):
    """Every feasible count of 10 mg among first-category active recipients."""
    n1, n2 = [item["active"] for item in pair]
    if n1 + n2 != 150 or min(n1, n2) <= 0:
        raise ValueError("Unexpected active allocation")
    return [(i / n1, (76 - i) / n2) for i in range(max(0, 76 - n2), min(n1, 76) + 1)]


def subgroup(q, w, changes, reported):
    first = {"sex": ~q["female"], "age": q["age"] < 65, "bmi": q["bmi"] >= 25}
    result = {}
    for key, mask in first.items():
        pair = reported[key]
        cells = []
        for j, keep in enumerate((mask, ~mask)):
            z = w * keep
            mass = z.sum()
            if mass <= 0:
                raise ValueError("Empty subgroup")
            z /= mass
            ten, high = [float(z @ changes[d]) for d in data.DOSES]
            blended = (ten * 76 + high * 74) / 150
            cells.append(
                {
                    "category": S3[key][j + 2],
                    "weight": mass,
                    "effective": 1 / (z @ z),
                    "10": ten,
                    "25": high,
                    "pooled": scores.pair(blended, pair[j]["estimate"]),
                }
            )
        a, b = cells
        observed = b["pooled"]["observed"] - a["pooled"]["observed"]

        def gradient(sa, sb, a=a, b=b):
            return sb * b["10"] + (1 - sb) * b["25"] - sa * a["10"] - (1 - sa) * a["25"]

        mix = [gradient(sa, sb) for sa, sb in shares(pair)]
        result[key] = {
            "cells": cells,
            "second_minus_first": scores.pair(gradient(76 / 150, 76 / 150), observed),
            "equal_mix": gradient(0.5, 0.5),
            "allocation_range": [min(mix), max(mix)],
        }
    return result


def ceiling(sd, width=0.5):
    """Sharp expected mass in an interval for any location mixture at fixed SD."""
    if not (0 < sd < np.inf and 0 < width < np.inf):
        raise ValueError("Expected positive interval and background SD")
    return 100 * erf(width / (2 * sqrt(2) * sd))


def band(rates):
    return rates["7.0"] - rates["6.5"]


def bands(archive):
    results = {}
    for k in src.PAPERS:
        arm = {}
        for d in scores.ARMS:
            item = {}
            for method, key in (
                ("original", "predicted"),
                ("trained", "predicted"),
                ("original", "observed"),
            ):
                r = {
                    level: archive["primary"][level]["study_errors"][method][k]["arms"][
                        d
                    ][key]
                    for level in scores.LEVELS
                }
                item[method if key == "predicted" else key] = band(r)
            arm[d] = item
        results[k] = arm
    return results


def shift_check(b, w, changes, observed):
    """Substitute adjusted mean changes for model changes as a diagnostic only."""
    rows = {}
    control = observed["a1c"]["changes"]["control"]["estimate"]
    for dose in scores.ARMS:
        d = changes[dose] if dose != "control" else np.zeros_like(b)
        actual = observed["a1c"]["changes"][dose]["estimate"]
        r = {}
        for name, shift in {
            "original": 0.0,
            "control_change": control,
            "arm_change": actual - w @ d,
        }.items():
            r[name] = {}
            for level in scores.LEVELS:
                z = (float(level) - b - d - shift) / m.parallel.REFERENCE_SD
                rate = 100 * (w @ np.where(z == 0, 0.5, levels.normal(z)))
                r[name][level] = scores.pair(
                    rate, float(observed["rates"][level]["printed_percent"][dose])
                )
        rows[dose] = r
    return rows


def analyze(s3):
    if sha256(scores.OUT.read_bytes()).hexdigest() != SCORE_SHA:
        raise ValueError("Recheck the Korean trial archive")
    forecast = scores.locked()
    archive = scores.archive()
    q = m.generator.generate(m.f.N, seed=m.f.SEED)
    w, _ = m.balance(q, forecast["inputs"][src.LIM])
    p = m.response.parameters(q, background="metformin")
    changes = {d: m.response.response(p, int(d), 24)["delta_a1c"] for d in data.DOSES}
    trial = forecast["studies"][src.LIM]["primary"]["active"]
    for d in data.DOSES:
        if abs(w @ changes[d] - trial[d]["delta_a1c"]) > 1.0e-8:
            raise ValueError("Recheck the frozen response")
    sub = subgroup(q, w, changes, s3)
    gradients = [r["second_minus_first"] for r in sub.values()]
    error = {
        label: mean(abs(v[tag]) for v in gradients)
        for label, tag in (("linked", "error"), ("no_interaction", "observed"))
    }
    shift = shift_check(q["a1c"], w, changes, archive["observed"][src.LIM])
    for dose, row in shift.items():
        for level in scores.LEVELS:
            expected = archive["primary"][level]["study_errors"]["original"][src.LIM][
                "arms"
            ][dose]["predicted"]
            if abs(row["original"][level]["predicted"] - expected) > 1e-7:
                raise ValueError("Recheck the frozen arm percentages")
    return simplify(
        {
            "exploratory": True,
            "score_sha256": SCORE_SHA,
            "s3": s3,
            "subgroup_pp": sub,
            "gradient_mae_pp": error,
            "band_percent": bands(archive),
            "max_expected_band_percent": ceiling(m.parallel.REFERENCE_SD),
            "lim_location_percent": shift,
        },
        8,
    )


def archive():
    return json.loads(OUT.read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write and not args.folder:
        parser.error("Supply the pinned supplement")
    result = analyze(extract(args.folder) if args.folder else archive()["s3"])
    if args.write:
        with OUT.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, allow_nan=False, ensure_ascii=False, indent=2)
            stream.write("\n")
    if not m.same(result, archive()):
        raise SystemExit("Exploratory result changed")
    print("Exploratory differences between categories", result["gradient_mae_pp"])
    print(
        "Original band's maximal expected share (%)",
        result["max_expected_band_percent"],
    )


if __name__ == "__main__":
    main()
