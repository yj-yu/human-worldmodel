"""Draw two panels from the frozen aggregate. No external plot dependencies."""

from __future__ import annotations

import argparse
import itertools
import json
from html import escape
from pathlib import Path

BASE = Path(__file__).parent
TINT = "#60758a"
INK = "#173449"
GREEN = "#087f75"
RED = "#b14935"


def figure(data):
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="560" viewBox="0 0 1120 560" role="img" aria-labelledby="title desc">',
        '<title id="title">Meal forecasts in an external CGM study</title>',
        '<desc id="desc">Absolute errors at four times and person-paired changes relative to the fixed model. Updating with a measurement through minute 30 helped chiefly at 60 minutes.</desc>',
        '<rect width="1120" height="560" fill="#f7fafc" rx="18"/>',
        '<g font-family="system-ui, sans-serif" style="font-variant-numeric:tabular-nums">',
    ]

    def text(x, y, value, c=INK, size=14, weight=450, align="start"):
        svg.append(
            f'<text x="{x}" y="{y}" fill="{c}" font-size="{size}" font-weight="{weight}" text-anchor="{align}">{escape(str(value))}</text>'
        )

    def line(x1, y1, x2, y2, c="#dce5eb", w=1, dash="none"):
        svg.append(
            f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-dasharray="{dash}"/>'
        )

    def dot(x, y, c, r=5):
        svg.append(
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" stroke="white" stroke-width="1.25"/>'
        )

    text(36, 37, "EXTERNAL TEST     /     BIG IDEAs LAB    ·    DUKE", GREEN, 14, 700)
    text(
        1080,
        37,
        f"{data['people']} people    /    {data['meals']} logged meals",
        TINT,
        15,
        550,
        "end",
    )
    text(36, 78, "A sensor reading helped most near the meal", INK, 29, 680)
    text(
        36,
        104,
        "Changes in interstitial glucose, mg/dL. Errors are averaged within each person first.",
        TINT,
        16,
    )
    line(36, 123, 1084, 123)
    line(562, 145, 562, 490)
    text(36, 159, "A    Mean absolute error at each horizon", INK, 18, 650)
    text(591, 159, "B    Change in mean absolute error", INK, 18, 650)
    colors = {"fixed": INK, "kinetic": RED, "decay": GREEN}
    clock = [15, 30, 60, 120]

    def px(m):
        return round(76 + (m - 15) * 4.2, 2)

    def py(v):
        return round(432 - v * 7.5, 2)

    for v in (0, 5, 10, 15, 20, 25, 30):
        line(px(15), py(v), px(120), py(v))
        text(60, py(v) + 5, v, TINT, 13, 450, "end")
    for m in clock:
        text(px(m), 457, f"+{m}", TINT, 14, 550, "middle")
    text(297, 485, "Minutes after the logged meal", TINT, 14, 450, "middle")
    left = 76
    for k, label in [
        ("fixed", "Fixed"),
        ("kinetic", "Fitted"),
        ("decay", "Fitted + reading by 30 min"),
    ]:
        v = (
            data["scores"][k]["by_time"]
            if k != "decay"
            else data["after_30"]["scores"][k]["by_time"]
        )
        points = list(zip(clock[-len(v) :], v, strict=True))
        line(left, 184, left + 17, 184, colors[k], 3)
        text(left + 23, 189, label, colors[k], 13, 600)
        left += 88
        for (a, b), (c, d) in itertools.pairwise(points):
            line(
                px(a),
                py(b),
                px(c),
                py(d),
                colors[k],
                2.6,
                "6 4" if k == "decay" else "none",
            )
        for m, p in points:
            dot(px(m), py(p), colors[k], 4.5)
        text(
            px(60) + (-51 if k == "fixed" else 5),
            py(v[-2]) + (-15 if k == "kinetic" else 25),
            f"{v[-2]:.2f}",
            colors[k],
            13,
            650,
        )

    def x(v):
        return round(825 + 26 * v, 2)

    text(591, 190, "Four horizons vs fixed equations", TINT, 14, 550)
    text(591, 350, "+60 and +120 min vs fitted equations", TINT, 14, 550)
    for v in range(-4, 9, 2):
        for a, b in [(202, 319), (360, 432)]:
            line(
                x(v), a, x(v), b, "#91a7b4" if not v else "#dce5eb", 1.5 if not v else 1
            )
        text(x(v), 457, str(v).replace("-", "−"), TINT, 13, 450, "middle")
    for j, (key, label) in enumerate(
        [
            ("hold", "Hold baseline"),
            ("mean", "Training mean"),
            ("ridge", "Ridge"),
            ("kinetic", "Fitted"),
            ("latest", "Hold latest"),
            ("decay", "Update"),
        ]
    ):
        v = (data if j < 4 else data["after_30"])["scores"][key]
        c = colors.get(key, "#566f85")
        y = 215 + 31 * j if j < 4 else 379 + 34 * (j - 4)
        text(591, y + 5, label, c, 14, 550)
        lo, hi = v["interval"]
        line(x(lo), y, x(hi), y, c, 2.4)
        dot(x(v["difference"]), y, c, 5.6)
        text(
            1082, y + 5, f"{v['difference']:+.2f}".replace("-", "−"), c, 14, 650, "end"
        )
    text(
        825, 485, "Lower error    ←    0    →    Higher error", TINT, 14, 450, "middle"
    )
    line(36, 503, 1084, 503)
    text(
        36,
        527,
        "Intervals use 10,000 paired participant resamples. Overlapping lines at +120 min indicate similar errors.",
        INK,
        13,
    )
    text(
        36,
        547,
        "Cho et al., PhysioNet 1.1.3 (ODC-By 1.0)    ·    Trained on Hall et al., PLOS Biology 2018 (CC BY 4.0)    ·    Secondary update analysis",
        TINT,
        12,
    )
    return "\n".join([*svg, "</g></svg>", ""])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    src = figure(json.loads((BASE / "meal_external.json").read_text()))
    target = BASE / "meal_transfer.svg"
    if a.check:
        if target.read_text() != src:
            raise SystemExit("Stale figure")
    else:
        target.write_text(src, encoding="utf-8")
