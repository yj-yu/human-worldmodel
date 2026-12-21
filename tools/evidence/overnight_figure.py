"""Show held-person error and the effect of updating an overnight forecast."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

FILE = Path(__file__).with_name("overnight.svg")
INK = "#102e43"
NOTE = "#40586a"
LINE = "#cadbe1"
WATER = "#00796b"
FAST = "#7b4b99"
BOTH = "#b34822"
NAMES = (
    ("forecast", "Sealed forecast", INK),
    ("morning", "Hydration", WATER),
    ("fasting", "Fasting glucose", FAST),
    ("fasting_hydration", "Fasting + hydration", BOTH),
)


def render():
    data = json.loads(FILE.with_name("overnight_results.json").read_bytes())
    art = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1140" height="767" viewBox="0 0 1140 767" role="img" aria-labelledby="title description" font-family="Arial,Helvetica,sans-serif">',
        '<title id="title">Can prescribed water predict the next day?</title>',
        '<desc id="description">The dose model adds about 31 mOsm/kg of urine osmolality error versus a mean. Updating glucose estimates with measured hydration lowers error at one hour but raises it over all sampled times on available pairs.</desc>',
        '<rect width="1140" height="767" rx="14" fill="#f5f9fa"/>',
    ]

    def txt(x, y, s, sz=16, c=INK, w=400, anchor="start"):
        art.append(
            f'<text x="{x}" y="{y}" text-anchor="{anchor}" font-weight="{w}" font-size="{sz}" fill="{c}">{escape(str(s))}</text>'
        )

    def line(x1, y1, x2, y2, c=LINE, width=1, dash=""):
        rule = f' stroke-dasharray="{dash}"' if dash else ""
        art.append(
            f'<path d="M{x1:g} {y1:g}L{x2:g} {y2:g}" fill="none" stroke="{c}" stroke-width="{width}"{rule}/>'
        )

    def dot(x, y, c, size=5):
        art.append(
            f'<circle cx="{x:g}" cy="{y:g}" fill="{c}" stroke="white" stroke-width="1.5" r="{size}"/>'
        )

    txt(32, 41, "Water today, a glucose challenge tomorrow", 29, INK, 700)
    txt(
        32,
        70,
        "Same people, two visits. Each error is evaluated on people excluded from training. Smaller errors are better.",
        17,
        NOTE,
    )
    line(32, 91, 1108, 91)
    txt(32, 122, "A    Morning urine osmolality", 20, INK, 700)
    txt(32, 148, "Absolute error of the visit difference   ·   16 people", 15, NOTE)
    for j, (k, title) in enumerate(
        [
            ("zero", "Assume no effect"),
            ("mean", "Training mean"),
            ("dose", "Water dose"),
        ]
    ):
        y = 182 + j * 38
        v = data["morning"]["urine"]["estimates"][k]["mae"]
        tint = {"zero": "#97acb5", "dose": BOTH, "mean": WATER}[k]
        txt(32, y + 5, title, 16)
        line(190, y, 190 + 0.58 * v, y, tint, 14)
        txt(205 + 0.58 * v, y + 6, f"{v:.1f}", 16, INK, 600)
    txt(190, 290, "Mean absolute error (mOsm/kg)", 14, NOTE)
    line(539, 108, 539, 294)
    p = data["primary"]
    txt(572, 122, "B    Error of dose minus mean", 20, INK, 700)
    txt(572, 148, "95% bootstrap intervals   ·   10,000 participant draws", 15, NOTE)

    def xpos(v):
        return 780 + v * 3

    line(xpos(0), 165, xpos(0), 257, NOTE, 1.2, "4 3")
    for j, (k, name) in enumerate(
        [("fixed", "Fixed errors"), ("refitted", "Refit models")]
    ):
        y = 184 + j * 47
        lo, hi = p[k + "_interval"]
        txt(572, y + 5, name, 16)
        x1 = xpos(lo)
        x2 = xpos(hi)
        line(x1, y, x2, y, BOTH, 3)
        for a in (x1, x2):
            line(a, y - 5, a, y + 5, BOTH, 2)
        dot(xpos(p["mae_shift"]), y, BOTH, 6)
        txt(1107, y + 5, f"[{lo:+.1f}, {hi:+.1f}]", 15, INK, 500, "end")
    txt(780, 275, "0", 14, NOTE, 500, "middle")
    txt(
        572,
        293,
        f"Observed shift  {p['mae_shift']:+.1f} mOsm/kg. The refit interval crosses zero.",
        15,
        NOTE,
    )
    line(32, 316, 1108, 316)
    txt(32, 352, "C    How much does an update change glucose error?", 21, INK, 700)
    txt(
        32,
        382,
        "Mean absolute error of the visit difference, relative to the overnight forecast (mmol/L)",
        16,
        NOTE,
    )
    for j, (_, name, c) in enumerate(NAMES[1:]):
        line(35 + 184 * j, 419, 59 + 184 * j, 419, c, 2.5)
        dot(47 + 184 * j, 419, c)
        txt(66 + 184 * j, 424, name, 15, c, 600)

    def at(j):
        return 90 + j * 74

    def yval(v):
        return 553 - 310 * v

    table = data["updates"]["paired"]["times"]
    art.append(
        f'<rect x="{at(3) - 21}" y="448" width="42" height="210" fill="#d5e5ec" rx="5"/>'
    )
    for v in [0.3, 0.15, 0, -0.15, -0.3]:
        txt(73, yval(v) + 5, f"{v:+.2f}" if v else "0", 14, NOTE, 500, "end")
        line(84, yval(v), 622, yval(v), NOTE if v == 0 else LINE, 1.3 if v == 0 else 1)
    for j, minute in enumerate(table):
        txt(at(j), 678, minute, 14, INK, 700 if minute == "60" else 400, "middle")
    for key, _, col in NAMES[1:]:
        prev = None
        for j, panel in enumerate(table.values()):
            e = panel["estimates"]
            v = e[key]["mae"] - e["forecast"]["mae"]
            x, y = at(j), yval(v)
            if prev:
                line(*prev, x, y, col, 2.5)
            dot(x, y, col, 6 if j == 3 else 5)
            prev = x, y
    txt(347, 706, "Minutes after 75 g glucose", 15, NOTE, 500, "middle")
    line(656, 398, 656, 700)
    txt(685, 421, "Absolute errors (mmol/L)", 18, INK, 700)
    txt(685, 448, "Time span", 14, NOTE)
    for x, label in [(942, "60 min"), (1023, "All"), (1103, "Complete")]:
        txt(x, 448, label, 14, NOTE, 600, "end")
    line(685, 461, 1108, 461)
    for j, (key, name, c) in enumerate(NAMES):
        y = 489 + j * 32
        txt(685, y, name, 16, c, 600)
        vals = [
            table["60"]["estimates"][key]["mae"],
            data["updates"]["paired"]["mae"][key],
            data["updates"]["complete"]["mae"][key],
        ]
        for x, v in zip((942, 1023, 1103), vals, strict=True):
            txt(x, y, f"{v:.3f}", 16, INK, 600, "end")
    line(685, 602, 1108, 602)
    txt(685, 630, "All   ·   116 paired times from 15 people", 15, NOTE)
    txt(685, 655, "Complete   ·   13 people with all eight pairs", 15, NOTE)
    txt(685, 680, "Models are refitted for each support.", 15, NOTE)
    txt(
        32,
        745,
        "Source    Harriet Carroll, University of Bath (2018)   ·   CC BY 4.0   ·   Paired predictions and errors calculated for Human Worldmodel",
        14,
        NOTE,
    )
    return "\n".join(art + ["</svg>", ""])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if FILE.read_text("utf-8") != render():
            raise ValueError("Figure changed")
    else:
        FILE.write_text(render(), encoding="utf-8")
