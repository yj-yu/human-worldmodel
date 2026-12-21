"""Draw only the held-person HuMet summaries. No individual traces."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

FILE = Path(__file__).with_name("humet.svg")
INK, SOFT, LINE = "#142e3e", "#475f72", "#d4e0e6"
TEAL, AMBER, BLUE = "#036b61", "#ac4b15", "#37529b"


def render():
    d = json.loads(FILE.with_name("humet_results.json").read_text())
    level = d["held_person"]["level"]
    paths = level["predicted"]
    start = d["held_person"]["episodes"]
    noon = start["B"]["onset"][0] - start["A"]["onset"][0]
    table = d["exploratory_direction"]
    observed = [noon] + [v[0] for v in level["observed"]]
    title = "Same lunch, different mornings"
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="735" viewBox="0 0 1120 735" role="img" aria-labelledby="title desc" font-family="Arial, Helvetica, sans-serif">',
        f'<title id="title">{title}</title>',
        '<desc id="desc">In the HuMet study of 15 men the mean glucose difference between two lunches changed from negative at one hour to positive at three hours. The models with and without the morning measurements missed the reversal. The interval for the error difference includes zero.</desc>',
        '<rect width="1120" height="735" fill="#fff"/>',
    ]

    def label(x, y, t, size=16, color=INK, weight=400, align="start"):
        svg.append(
            f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{weight}" text-anchor="{align}">{escape(str(t))}</text>'
        )

    def line(x1, y1, x2, y2, color=LINE, width=1, dash="none"):
        svg.append(
            f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="{width}" stroke-dasharray="{dash}"/>'
        )

    label(40, 47, title, 31, INK, 700)
    label(
        40,
        79,
        "Plasma glucose   /   HuMet   /   15 men   /   Every forecast excludes the participant being scored",
        17,
        SOFT,
    )
    line(40, 102, 1080, 102)
    label(40, 138, "B − A, mean glucose difference (mg/dL)", 21, INK, 700)
    label(40, 166, "A   Same formula 4 h earlier, after a 36 h fast", 16, SOFT)
    label(40, 189, "B   Glucose drink 4 h earlier", 16, SOFT)
    label(651, 138, "Error in the individual difference", 21, INK, 700)
    label(651, 166, "Mean absolute error over 4 h (mg/dL)", 16, SOFT)

    def xx(h):
        return 91 + 119 * h

    def yy(value):
        return round(360 - 9.3 * value, 2)

    for v in range(-10, 16, 5):
        y = yy(v)
        label(74, y + 5, f"{v:+}" if v else "0", 15, SOFT, 400, "end")
        line(89, y, 590, y, SOFT if not v else LINE, 1.35 if not v else 1)
    for h, t in enumerate(("Noon", "+1 h", "+2 h", "+3 h", "+4 h")):
        label(xx(h), 489, t, 15, SOFT, 400, "middle")
    series = [("Observed", observed, TEAL, "none", 40)]
    for name, k, c, dash, x in [
        ("With morning labs", "memory", AMBER, "none", 198),
        ("Without", "refit", BLUE, "6 4", 443),
    ]:
        series.append((name, [noon] + [q[0] for q in paths[k]], c, dash, x))
    for name, ys, c, dash, x in reversed(series):
        line(x, 521, x + 29, 521, c, 3, dash)
        label(x + 38, 527, name, 16, c, 600)
        coords = " ".join(f"{xx(h)},{yy(y)}" for h, y in enumerate(ys))
        svg.append(
            f'<polyline points="{coords}" stroke="{c}" fill="none" stroke-width="3.3" stroke-dasharray="{dash}" stroke-linejoin="round"/>'
        )
        for i, y in enumerate(ys):
            if name == "Without":
                svg.append(
                    f'<rect x="{xx(i) - 4}" y="{yy(y) - 4}" width="8" height="8" fill="white" stroke="{c}" stroke-width="2"/>'
                )
            else:
                svg.append(
                    f'<circle cx="{xx(i)}" cy="{yy(y)}" r="{5 if name == "Observed" else 4}" fill="{c}"/>'
                )
    for h in [1, 3]:
        label(
            xx(h),
            yy(observed[h]) + (-14 if h == 3 else 35),
            f"{observed[h]:+.2f}",
            18,
            TEAL,
            700,
            "middle",
        )

    labels = [
        ("memory", "With morning labs", AMBER),
        ("refit", "Without morning labs", BLUE),
        ("mean", "Lunch-specific mean", INK),
        ("pooled", "Same prediction for A and B", INK),
        ("hold", "Keep the noon level", INK),
    ]
    for i, (key, name, c) in enumerate(labels):
        v = level["mae"][key][0]
        y = 208 + i * 48
        label(651, y, name, 16, c, 600)
        label(1068, y, f"{v:.2f}", 17, c, 700, "end")
        line(651, y + 14, 1068, y + 14, LINE, 5)
        line(651, y + 14, 651 + v * 17, y + 14, c, 5)
    p = d["primary"]
    delta = p["difference"]
    lo, hi = p["refit_95"]
    label(
        651,
        466,
        f"With − without    {delta:+.2f}  [{lo:+.2f}, {hi:+.2f}]",
        18,
        INK,
        700,
    )
    label(651, 494, "95% interval from resampling and refitting.", 16, SOFT)
    label(
        651,
        520,
        f"Added history improved error for {p['wins']} of {p['n']} people.",
        16,
        SOFT,
    )
    svg.append('<rect x="40" y="564" rx="12" width="1040" height="99" fill="#edf6f5"/>')
    label(63, 598, "Three hours after lunch   /   Exploratory check", 18, TEAL, 700)
    label(
        63,
        632,
        f"B exceeded A in {table['observed_positive'][2]} of {p['n']} people. The number predicted was {table['predicted_positive']['memory'][2]} with morning labs and {table['predicted_positive']['refit'][2]} without.",
        17,
        INK,
    )
    label(
        40,
        701,
        "HuMet, Weinisch et al. (2024). The order was fixed. The two mornings differ in earlier fasting and intake.",
        16,
        SOFT,
    )
    return "\n".join([*svg, "</svg>", ""])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if FILE.read_text() != render():
            raise SystemExit("HuMet figure changed")
    else:
        FILE.write_text(render())
