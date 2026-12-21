"""Display the support and matched errors without hiding the simple baseline."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

FILE = Path(__file__).with_name("dose.svg")
INK, SOFT, LINE = "#183246", "#4c6272", "#ccdce2"
BRNO, DUKE, AMBER = "#006e66", "#634591", "#a3491d"
SITES = (("brno", "Brno", BRNO), ("duke", "Duke", DUKE))
BANDS = (
    "0–25",
    "25–50",
    "50–75",
    "75–100",
    "100–125",
    "125–150",
    ">150 to <300",
    "≥300",
)


def render():
    data = json.loads(FILE.with_name("dose_results.json").read_bytes())["sites"]
    art = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="794" viewBox="0 0 1160 794" role="img" aria-labelledby="title description" font-family="Arial,Helvetica,sans-serif">',
        '<title id="title">What changes after the first half hour of a meal?</title>',
        '<desc id="description">The glucose error at one hour fell by 0.80 mg/dL in Brno and 1.27 at Duke when the first half hour of observations was revealed. At Duke the improvement over carrying the last measurement forward is uncertain. Only three of 3,582 Brno meal bins in the training windows had at least 300 grams of carbohydrate.</desc>',
        '<rect width="1160" height="794" rx="14" fill="#f3f8fa"/>',
    ]

    def txt(x, y, s, sz=16, c=INK, b=400, align="start"):
        art.append(
            f'<text x="{x:g}" y="{y}" font-size="{sz}" fill="{c}" font-weight="{b}" text-anchor="{align}">{escape(s)}</text>'
        )

    def line(x, y, x2, y2, c=LINE, w=1, dash=False):
        pattern = ' stroke-dasharray="4 4"' if dash else ""
        art.append(
            f'<path d="M{x:g} {y:g}L{x2:g} {y2:g}" stroke="{c}" stroke-width="{w}"{pattern}/>'
        )

    def box(x, y, w, h, c="#fff", r=10):
        art.append(
            f'<rect x="{x}" y="{y}" width="{w:g}" height="{h}" fill="{c}" rx="{r}"/>'
        )

    def f(v):
        return f"{v:+.2f}".replace("-", "−")

    txt(25, 42, "What changes after the first half hour of a meal?", 29, INK, 700)
    txt(
        26,
        70,
        "Sensor glucose  ·  60 minutes after the recorded meal bin  ·  Equal weight for each person  ·  Lower mean absolute error is better",
        17,
        SOFT,
    )
    box(22, 96, 395, 601)
    box(435, 96, 703, 331)
    box(435, 445, 703, 252)
    txt(43, 131, "Carbohydrate in the training logs", 20, INK, 700)
    bins = data["brno"]["support"]["in_window"]
    txt(43, 159, "Brno   ·   3,582 distinct five-minute bins", 16, SOFT)
    txt(43, 199, "Grams", 15, SOFT, 600)
    txt(326, 199, "Bins", 15, SOFT, 600, "end")
    txt(399, 199, "People", 15, SOFT, 600, "end")
    line(43, 210, 395, 210)
    for j, (label, row) in enumerate(zip(BANDS, bins["bands"].values(), strict=True)):
        y = 239 + 41 * j
        color = BRNO if j < 6 else AMBER
        txt(43, y, label, 15, color, 600)
        box(148, y - 14, 126 * row["bins"] / 1512, 15, color, 1)
        txt(326, y, f"{row['bins']:,}", 16, INK, 600, "end")
        txt(392, y, str(row["people"]), 16, INK, 600, "end")
        if j == 5:
            line(43, y + 15, 395, y + 15, AMBER, 1.5, True)
    txt(43, 575, "The model caps the 55 bins above 150 g.", 16, AMBER, 600)
    txt(43, 605, "Just one bin had both", 15, SOFT)
    txt(43, 628, "≥300 g carbohydrate and ≥84 g fat.", 15, SOFT)
    txt(43, 666, "People can contribute to several bands.", 15, SOFT)
    txt(456, 131, "How did the new estimate compare?", 20, INK, 700)
    txt(
        456,
        158,
        "Updated minus comparator   ·   Difference in absolute error, mg/dL   ·   95% limits",
        15,
        SOFT,
    )

    def x(z):
        return 982 + 55 * z

    for i in range(-5, 2):
        line(x(i), 177, x(i), 375, INK if i == 0 else LINE, 1.15, i != 0)
        txt(x(i), 400, str(i).replace("-", "−"), 14, SOFT, 500, "middle")
    for j, (key, label) in enumerate(
        [
            ("clock", "No new readings"),
            ("first", "First forecast"),
            ("hold_new", "Last reading"),
        ]
    ):
        top = 199 + 69 * j
        txt(456, top + 15, label, 15, INK, 650)
        for i, (site, name, c) in enumerate(SITES):
            y = top + 24 * i
            info = data[site]["evaluation"]["all"]["contrasts"]["new_minus_" + key][
                "error"
            ]
            lo, mid, hi = (info[k][0][0] for k in ("lower", "mean", "upper"))
            txt(606, y + 5, name, 15, c, 600)
            line(x(lo), y, x(hi), y, c, 2.4)
            line(x(lo), y - 4, x(lo), y + 4, c, 1.8)
            line(x(hi), y - 4, x(hi), y + 4, c, 1.8)
            if not i:
                art.append(f'<circle cx="{x(mid):g}" cy="{y}" r="5" fill="{c}"/>')
            else:
                art.append(
                    f'<path d="M{x(mid):g} {y - 6}l6 6 -6 6 -6 -6Z" fill="{c}"/>'
                )
            txt(1110, y + 6, f(mid), 16, c, 700, "end")
    txt(456, 478, "Absolute error on the same meal bins", 20, INK, 700)
    for px, label in [
        (456, "At 60 min"),
        (793, "First"),
        (901, "No update"),
        (1006, "Updated"),
        (1115, "Last value"),
    ]:
        txt(px, 516, label, 15, SOFT, 600, "start" if px == 456 else "end")
    line(456, 529, 1115, 529)
    for i, (site, name, c) in enumerate(SITES):
        g = data[site]["evaluation"]["all"]
        y = 555 + 32 * i
        txt(
            456, y, f"{name}   ·   {g['bins']:,} bins, {g['people']} people", 16, c, 600
        )
        for px, fit in zip(
            (793, 901, 1006, 1115), ("first", "clock", "new", "hold_new"), strict=True
        ):
            txt(
                px,
                y,
                f"{g['mae'][fit][0][0]:.2f}",
                17,
                INK,
                700 if fit == "new" else 400,
                "end",
            )
    line(456, 604, 1115, 604)
    txt(
        456,
        633,
        "Both 30-minute forecasts use the same logs. One masks the first 30 minutes",
        15,
        SOFT,
    )
    txt(
        456,
        656,
        "of glucose and pulse. Last value carries the latest observed glucose forward.",
        15,
        SOFT,
    )
    txt(
        24,
        727,
        "Intervals resample people, keeping model weights fixed. Bins below 150 g include the left endpoint. The 125–150 band includes 150.",
        15,
        SOFT,
    )
    txt(
        24,
        751,
        "Derived from BUT CGM (Brno, CC BY 4.0) and BIG IDEAs (Duke, ODC-By 1.0). Duke records were only used for evaluation.",
        15,
        SOFT,
    )
    txt(
        24,
        775,
        "Recorded schedules and sensor outcomes. This study cannot determine the response to a different meal or predict urine glucose.",
        15,
        SOFT,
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
