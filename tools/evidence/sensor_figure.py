"""Render a common scale for the locked sensor transfer and cohort checks."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

BASE = Path(__file__).parent
INK = "#173148"
MUTED = "#52697b"
GRID = "#d9e3e9"
TEAL = "#00766c"
RED = "#ad4228"
BLUE = "#325589"


def figure(development, ext):
    scores = ext["brno"]["sensor"]
    primary = scores["pairs"]["action-timing"]
    parts = ext["brno"]["carbohydrate_g"]
    xml = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1220" height="842" viewBox="0 0 1220 842" role="img" aria-labelledby="title description">',
        '<title id="title">The nutrient term changed forecast error differently across cohorts</title>',
        '<desc id="description">Adding composition reduced internal error but increased external error. In Brno, absolute error decreased below 40 grams of carbohydrate and increased above 80 grams. The logged groups overlap in participants.</desc>',
        '<rect width="1220" height="842" fill="#f4f7fa" rx="14"/>',
        '<g font-family="DejaVu Sans, sans-serif" style="font-variant-numeric:tabular-nums">',
    ]

    def text(x, y, content, size=15, color=INK, weight=400, align="start"):
        xml.append(
            f'<text x="{x}" y="{y}" text-anchor="{align}" fill="{color}" font-size="{size}" font-weight="{weight}">{escape(str(content))}</text>'
        )

    def line(x1, y1, x2, y2, color=GRID, width=1):
        xml.append(
            f'<path d="M {x1} {y1} L {x2} {y2}" stroke="{color}" stroke-width="{width}" stroke-linecap="round"/>'
        )

    def box(x, y, w, h, c="#ffffff", r=12):
        xml.append(
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}"/>'
        )

    def dot(x, y, color, r=6):
        xml.append(
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}" stroke="white" stroke-width="1.3"/>'
        )

    def signed(z):
        return f"{z:+.2f}".replace("-", "−")

    text(35, 38, "MEAL FORECASTS     /     LOCKED TRANSFER TEST", 14, TEAL, 700)
    text(1185, 38, "01     SENSOR GLUCOSE     •     mg/dL", 13, MUTED, 700, "end")
    text(35, 80, "Does meal composition improve the forecast?", 30, INK, 700)
    text(
        35,
        111,
        "Models see the same sensor readings through minute 30. Error is measured at 60 and 120 minutes from meal onset.",
        16,
        MUTED,
    )
    box(30, 137, 1160, 392)
    text(53, 174, "A    Change in mean absolute error", 19, INK, 700)
    text(
        1163,
        174,
        "With nutrients − without nutrients     ·     95% paired interval",
        15,
        MUTED,
        400,
        "end",
    )
    line(53, 195, 1164, 195)
    text(54, 224, "Comparison", 14, MUTED, 700)
    text(383, 224, "Reduced error", 14, TEAL, 700)
    text(903, 224, "Increased error", 14, RED, 700, "end")
    text(1163, 224, "Δ MAE  [95% interval]", 14, MUTED, 700, "end")

    def x(v):
        return round(383 + (v + 4) * 48, 2)

    box(44, 274, 1132, 37, "#eef4fa", 5)
    for v in [-4, -2, 0, 2, 4, 6]:
        line(x(v), 238, x(v), 476, MUTED if v == 0 else GRID, 1.5 if v == 0 else 1)
        text(x(v), 504, str(v).replace("-", "−"), 14, MUTED, 400, "middle")

    def row(y, title, n, interval, emphasis=False):
        mid, lo, hi = [interval[k][-1] for k in ["difference", "lower", "upper"]]
        c = TEAL if mid < 0 else RED
        text(54, y + 5, title, 15, INK, 700 if emphasis else 400)
        text(348, y + 5, n, 13, MUTED, 400, "end")
        line(x(lo), y, x(hi), y, c, 2.6)
        for end in (lo, hi):
            line(x(end), y - 5, x(end), y + 5, c, 1.5)
        dot(x(mid), y, c, 7 if emphasis else 6)
        text(
            1163,
            y + 5,
            f"{signed(mid)}   [{signed(lo)}, {signed(hi)}]",
            15,
            c,
            700 if emphasis else 400,
            "end",
        )

    row(
        254,
        "Development",
        f"{development['people']} people",
        development["pairs"]["action-timing"],
    )
    row(292, "Brno · primary", f"{scores['people']} people", primary, True)
    line(53, 325, 351, 325)
    text(54, 352, "Brno  /  Carbohydrate per meal", 14, MUTED, 700)
    for y, k, title in [
        (380, "below_40", "Below 40 g"),
        (419, "40_to_80", "40 to 80 g"),
        (458, "over_80", "Over 80 g"),
    ]:
        row(y, title, f"{parts[k]['episodes']} meals", parts[k]["action-timing"])
    text(54, 504, "Person-weighted  •  Both times", 13, MUTED)

    box(30, 544, 1160, 207)
    text(54, 580, "B    Brno  /  Absolute error at each horizon", 19, INK, 700)
    for xx, label, c in [(880, "60 minutes", BLUE), (1025, "120 minutes", TEAL)]:
        dot(xx, 574, c)
        text(xx + 14, 579, label, 14, MUTED)

    def xx(value):
        return round(380 + value * 20, 2)

    for t in range(0, 31, 5):
        line(xx(t), 603, xx(t), 721)
        text(xx(t), 740, str(t), 13, MUTED, 400, "middle")
    for i, (key, label) in enumerate(
        [
            ("fixed_update", "Physical model + last residual"),
            ("last", "Hold latest reading"),
            ("timing", "Learned without nutrients"),
            ("action", "Learned with nutrients"),
        ]
    ):
        y = 616 + 30 * i
        a, b, _ = scores["scores"][key]["mae"]
        text(54, y + 5, label)
        line(xx(a), y, xx(b), y, "#adc0cd", 2)
        dot(xx(a), y, BLUE, 5)
        dot(xx(b), y, TEAL, 5)
        text(1081, y + 5, f"{a:.2f}", 15, BLUE, 700, "end")
        text(1160, y + 5, f"{b:.2f}", 15, TEAL, 700, "end")
    text(
        34,
        780,
        "Development uses whole-person cross-validation. Brno participants can contribute to several carbohydrate groups.",
        14,
        MUTED,
    )
    text(
        34,
        802,
        "Intervals resample people, holding fits fixed. Subgroup results are descriptive. Protocol 673be4d  /  Weights 3586cbd.",
        14,
        MUTED,
    )
    text(
        34,
        824,
        "Sources    Hall et al. • PLOS Biology    /    Cho et al. • BIG IDEAs Lab 1.1.3    /    Šaclová et al. • BUT CGM 1.0.0",
        13,
        MUTED,
    )
    return "\n".join([*xml, "</g></svg>", ""])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    fit = json.loads((BASE / "sensor_fit.json").read_text(encoding="utf-8"))
    ext = json.loads((BASE / "sensor_external.json").read_text(encoding="utf-8"))
    svg = figure(fit["leave_one_person_out"], ext["results"])
    output = BASE / "sensor_transfer.svg"
    if args.check:
        if output.read_text(encoding="utf-8") != svg:
            raise ValueError("rebuild the sensor transfer figure")
    else:
        output.write_text(svg, encoding="utf-8")


if __name__ == "__main__":
    main()
