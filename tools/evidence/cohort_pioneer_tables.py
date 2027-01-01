"""Build all numeric tables and export the aggregate PIONEER 2 error audit."""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

from . import cohort_pioneer as p
from . import cohort_pioneer_diagnostics as diag
from . import cohort_pioneer_outcomes as data
from . import cohort_pioneer_score as score
from . import cohort_pioneer_sources as src
from .cohort_paper import n

FILE = Path(__file__).with_name("EXPOSURE_COHORT_PIONEER.md")
NAMES = {
    "simulated": "Scheduled",
    "adjusted": "Corrected",
    "ridge": "Full ridge",
    "simple": "HbA1c plus arm",
    "common": "Common shift",
    "retained": "Stay at 10",
    "adjusted_116": "Corrected (116)",
    "ridge_116": "Ridge (116)",
}
TITLES = {
    "age": "Age",
    "race": "Race",
    "ethnicity": "Ethnicity",
    "bmi": "BMI",
    "duration": "Duration",
    "a1c": "HbA1c",
}
SOURCE = {
    "means": "Means only",
    "registry": "Registry only",
    "measured": "Direct FPG",
    "variable": "Random effects",
    "replicate": "Second seed",
    "pooled": "Pooled generator",
}


def sig(y, k=3):
    return n(y, k, True)


def summaries():
    return p.read(), score.read(), src.read(), data.read(), diag.read()


def cells(records):
    frozen, s, baseline, outcomes, _ = records
    for family, raw in outcomes["week52_on_treatment"].items():
        for i, r in enumerate(raw["rows"]):
            label = baseline["pooled"][family][i]["label"].replace("kg/m 2", "kg/m²")
            forecast = frozen["groups"][family][i]["predicted"]
            errors = {
                k: s["groups"]["raw"]["cells"][family][k]["errors"][i] for k in p.FIT
            }
            yield family, raw["figure"], label, r, forecast, errors


def export(stream):
    w = csv.writer(stream, lineterminator="\n")
    w.writerow(
        [
            "trial",
            "week",
            "endpoint",
            "estimand",
            "figure_panel",
            "family",
            "published_stratum",
            "baseline_n",
            "baseline_a1c_pct",
            "adjusted_change_pp",
            *["change_" + k + "_pp" for k in p.FIT],
            *["error_" + k + "_pp" for k in p.FIT],
        ]
    )
    for family, fig, label, r, forecast, errors in cells(summaries()):
        w.writerow(
            [
                src.STUDY,
                52,
                "HbA1c",
                "trial product",
                fig,
                family,
                label,
                r["baseline_n"],
                r["baseline_mean"],
                r["change"],
                *(forecast[k] for k in p.FIT),
                *(errors[k] for k in p.FIT),
            ]
        )


def reports():
    records = summaries()
    frozen, s, _, _, d = records
    c = s["main"]
    main = frozen["main"]["visits"]

    def arm(k):
        return [main[k][z] for z in score.MAIN]

    def hb(k, label):
        v = c["a1c"][k]
        return [
            label,
            v["n"],
            n(v["observed"], 1),
            n(v["sd"], 1),
            *(sig(x) for x in arm(k[:2])),
            *(sig(v["errors"][z]) for z in score.MAIN),
        ]

    def rate(w, k):
        v = c["targets"][w][k]
        return [
            w,
            "&lt;7%" if k == "7.0" else "≤6.5%",
            f"{v['yes']} / {v['n']}",
            n(v["observed"]),
            *(n(100 * main[w]["target"][k][z]) for z in score.MAIN),
            n(v["all_missing_fail"]) + " to " + n(v["all_missing_pass"]),
        ]

    def alt(z):
        v = s["groups"]["raw"]["average"][z]
        return [
            NAMES[z],
            sig(main["26"][z]),
            n(c["a1c"]["26"]["absolute"][z], 3),
            n(c["mean_target_error"][z]),
            n(v["mae"], 3),
            n(v["centered_mae"], 3),
        ]

    def different(k, label):
        g = s["sensitivity"][k]
        u = g["a1c"]["26"]
        return [
            label,
            *(sig(u["errors"][z]) for z in score.MAIN),
            sig(u["adjusted_minus_simulated"]),
            *(n(g["mean_target_error"][z]) for z in score.MAIN),
        ]

    def strata(k, label):
        entries = s["groups"]["raw"]["cells"][k]
        return [
            label,
            *(n(entries[z]["mae"], 3) for z in score.MAIN),
            *(n(entries[z]["centered_mae"], 3) for z in (*score.MAIN, "common")),
        ]

    def decomp(k):
        v = d["arm"]["26"]["rates"][k]
        return [
            "&lt;7%" if k == "7.0" else "≤6.5%",
            *(n(v[z]) for z in ("scheduled", "only_mean", "only_shape", "adjusted")),
            *(
                sig(v[z], 2)
                for z in ("location_contribution", "shape_contribution", "net")
            ),
        ]

    return {
        "visit": [
            hb(k, l)
            for k, l in zip(
                score.LABELS,
                ("26 in trial", "26 on treatment", "52 in trial"),
                strict=True,
            )
        ],
        "rate": [rate(w, k) for w in ("26", "52") for k in ("7.0", "6.5")],
        "families": [strata(k, label) for k, label in TITLES.items()],
        "cells": [
            [
                fig,
                TITLES[family],
                label.replace("<", "&lt;"),
                r["baseline_n"],
                n(r["change"], 1),
                *(sig(pred[z]) for z in score.MAIN),
                *(sig(e[z]) for z in score.MAIN),
            ]
            for family, fig, label, r, pred, e in cells(records)
        ],
        "fits": [alt(z) for z in p.FIT],
        "designs": [different(k, label) for k, label in SOURCE.items()],
        "paths": [decomp(k) for k in ("7.0", "6.5")],
    }


def render(doc):
    for name, rows in reports().items():
        tag = "<!-- " + name + " -->\n"
        start, body = doc.split(tag)
        header, divider, rest = body.split("\n", 2)
        _, tail = rest.split("\n\n", 1)
        if (
            not divider.startswith("|---")
            or not rows
            or any(header.count("|") != len(r) + 1 for r in rows)
        ):
            raise ValueError(f"Check table {name}")
        lines = ["| " + " | ".join(map(str, r)) + " |" for r in rows]
        doc = start + tag + "\n".join([header, divider, *lines]) + "\n\n" + tail
    return doc


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    flags = cli.add_mutually_exclusive_group()
    flags.add_argument("--write", action="store_true")
    flags.add_argument("--csv", action="store_true")
    args = cli.parse_args()
    if args.csv:
        export(sys.stdout)
    else:
        raw = FILE.read_text()
        expected = render(raw)
        if args.write:
            FILE.write_text(expected)
        if FILE.read_text() != expected:
            raise ValueError("Update PIONEER tables")
