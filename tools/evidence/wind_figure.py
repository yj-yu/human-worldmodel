"""Draw the held-out, speed-stratified wind results. See WIND.md."""

import argparse
import json
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
INK = "#172d42"
SUB = "#4a6175"
LINE = "#d6dfe7"
DARK = "#14766b"
LITE = "#eef7f5"
BASE = "#a65c27"
FONT = "Arial, Helvetica, sans-serif"


def draw():
    outside = json.loads((HERE / "wind_external.json").read_text())["gaits"]
    svg = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="1060" height="548" viewBox="0 0 1060 548" font-family="{FONT}" role="img" aria-labelledby="title desc">',
        '<title id="title">Change in oxygen uptake from wind direction</title>',
        '<desc id="desc">Observed versus predicted effects in an independent wind tunnel. Compared with a zero contrast, direction reduced error at 4 and 6 m/s but not at 2 m/s.</desc>',
        '<rect width="1060" height="548" fill="white"/>',
    ]

    def label(x, y, s, c=INK, size=16, w=400, a="start"):
        svg.append(
            f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{w}" fill="{c}" text-anchor="{a}">{escape(str(s))}</text>'
        )

    def line(x, y, end, b, c=LINE, width=1):
        svg.append(
            f'<line x1="{x}" y1="{y}" x2="{end}" y2="{b}" stroke="{c}" stroke-width="{width}"/>'
        )

    def dot(x, y, c, actual=False):
        if actual:
            svg.append(f'<circle cx="{x}" cy="{y}" r="5.4" fill="{c}"/>')
        else:
            svg.append(
                f'<path d="M{x - 6},{y}l6,-6l6,6l-6,6Z" fill="white" stroke="{c}" stroke-width="2.6"/>'
            )

    label(30, 39, "Does airflow direction improve the prediction?", size=26, w=700)
    label(
        30,
        69,
        "Headwind minus tailwind, each relative to its own zero-flow trial. Oxygen uptake in mL/kg/min.",
        SUB,
        17,
    )
    label(30, 116, "Gait", SUB, 15, 600)
    label(118, 116, "m/s", SUB, 15, 600, "end")
    label(174, 116, "n", SUB, 15, 600, "end")
    label(202, 116, "Mean effect", INK, 17, 600)
    label(660, 116, "Mean absolute error", INK, 17, 600)

    def x1(v):
        return round(238 + v * 54, 1)

    def x2(v):
        return round(665 + v * 54, 1)

    for i in [1, 2, 4, 5]:
        svg.append(
            f'<rect x="20" y="{141 + i * 42}" width="1020" height="42" fill="{LITE}"/>'
        )
    for v in range(6):
        for x in [x1(v), x2(v)]:
            line(x, 138, x, 393, "#a9bbcb" if v == 0 else LINE)
            label(x, 413, v, SUB, 14, 400, "middle")
    line(20, 137, 1040, 137)
    line(20, 267, 1040, 267)
    line(20, 393, 1040, 393)
    for i, g in enumerate(("run", "walk")):
        for j, u in enumerate(("2", "4", "6")):
            y = 162 + (i * 3 + j) * 42
            d = outside[g]["speeds"][u]
            if j == 0:
                label(30, y + 6, g.title(), INK, 16, 700)
            label(118, y + 6, u, INK, 16, 500, "end")
            label(174, y + 6, d["people"], SUB, 16, 400, "end")
            a, b = d["observed"], d["directed"]["mean"]
            c, e = d["ignored"]["mae"], d["directed"]["mae"]
            for x, z, color, start, p, q in [
                (x1(a), x1(b), INK, 539, a, b),
                (x2(c), x2(e), BASE, 965, c, e),
            ]:
                line(x, y - 4, z, y + 4, "#9eafbd", 2)
                dot(x, y - 4, color, True)
                dot(z, y + 4, DARK)
                label(start + 10, y - 1, f"{p:.2f}", color, 14, 600)
                label(start + 10, y + 15, f"{q:.2f}", DARK, 14, 600)
    for x, c, t in [
        (208, INK, "Observed"),
        (340, DARK, "Predicted"),
        (669, BASE, "Ignore wind"),
        (837, DARK, "Use direction"),
    ]:
        dot(x, 444, c, c != DARK)
        label(x + 14, 449, t, c, 15, 600)
    label(
        30,
        485,
        "Available pairs at each speed. The primary running comparison requires all three speeds (9 people).",
        INK,
        15,
    )
    label(
        30,
        512,
        "External study by Yamashita, Ly, Smallcombe & Havenith (2024). Derived comparisons under CC BY-SA 4.0.",
        SUB,
        14,
    )
    label(
        30,
        533,
        "Data DOI 10.17028/rd.lboro.25895398.v1   ·   Model fit from Luciano et al. (2026), DOI 10.6084/m9.figshare.30627491.v2",
        SUB,
        14,
    )
    return "\n".join([*svg, "</svg>", ""])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    target = HERE / "wind_contrasts.svg"
    if cli.parse_args().check:
        if target.read_text(encoding="utf-8") != draw():
            raise SystemExit("Wind figure changed")
    else:
        target.write_text(draw(), encoding="utf-8")
