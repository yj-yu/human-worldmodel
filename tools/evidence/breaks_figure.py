"""A readable overview of the two endpoints discussed in BREAKS.md."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
FIGURE = HERE / "breaks.svg"
INK = "#102e43"
SLATE = "#455f71"
GRID = "#cddce2"
RAW = "#006c65"
DELTA = "#ad4a21"


def render():
    results = json.loads((HERE / "breaks_results.json").read_bytes())
    art = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="628" viewBox="0 0 1100 628" role="img" aria-labelledby="title desc" font-family="Arial,Helvetica,sans-serif">',
        '<title id="title">Predicting a change in walking speed from slower walks</title>',
        '<desc id="desc">The pulse difference is largely missed. Refit intervals for pulse cross zero. The exploratory calf change score favors pace. Each person was omitted from each corresponding fit.</desc>',
        '<rect width="1100" height="628" fill="#fff"/>',
    ]

    def text(x, y, s, color=INK, size=16, w=400, a="start"):
        art.append(
            f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" text-anchor="{a}" font-weight="{w}">{escape(s)}</text>'
        )

    def line(x, y, x2, y2, c=GRID, w=1):
        art.append(
            f'<path d="M{x:.2f} {y:.2f} L{x2:.2f} {y2:.2f}" stroke="{c}" stroke-width="{w}" stroke-linecap="round"/>'
        )

    def dot(x, y, c, solid):
        fill = c if solid else "white"
        art.append(
            f'<circle cx="{x:.2f}" cy="{y:.2f}" r="5" stroke="{c}" stroke-width="2.5" fill="{fill}"/>'
        )

    def signed(value):
        return f"{value:+.2f}".replace("-", "−")

    text(
        34, 40, "What changes when the same five-minute walks get faster?", INK, 27, 700
    )
    text(
        34,
        70,
        "6.0 minus 3.2 km/h  ·  21 adults  ·  Training on sitting and 3.2 km/h in the other 20 people only",
        SLATE,
        18,
    )
    line(34, 91, 1066, 91)
    text(34, 121, "Paired means", INK, 19, 700)
    for x, c, s in [(209, RAW, "Raw visit"), (352, DELTA, "Change from baseline")]:
        line(x, 115, x + 20, 115, c, 4)
        text(x + 31, 121, s, c, 16, 600)
    text(586, 121, "Error relative to predicting no difference", INK, 19, 700)
    for i, (signal, heading, unit, mi, ma, ticks, lim) in enumerate(
        [
            ("hr", "Pulse", "bpm", -2, 6, (-2, 0, 2, 4, 6), 3),
            ("calf", "Calf skin", "°C", 0, 1.8, (0, 0.5, 1, 1.5), 0.55),
        ]
    ):
        top = 147 + 216 * i
        rows = results["channels"][signal]["closing" if not i else "point"]
        text(34, top + 12, heading, INK, 17, 700)
        text(34, top + 33, unit, SLATE, 15)

        def project(v, high=ma, low=mi, offset=top):
            return offset + 156 - (v - low) * 145 / (high - low)

        for val in ticks:
            y = project(val)
            line(135, y, 541, y, SLATE if not val else GRID)
            text(123, round(y) + 5, f"{val:g}".replace("-", "−"), SLATE, 14, a="end")
        for j, t in enumerate((60, 120, 180)):
            text(194 + j * 143, top + 180, f"{t} min", SLATE, 15, a="middle")
        left, span = 750, 310
        x0 = left + span / 2
        line(left, top + 151, left + span, top + 151)
        for lo, hi in ((5, 43), (72, 119), (144, 151)):
            line(x0, top + lo, x0, top + hi, SLATE)
        for k in (-1, 0, 1):
            x = x0 + span * k / 2
            line(x, top + 151, x, top + 156, SLATE)
            text(x, top + 176, f"{k * lim:g}".replace("-", "−"), SLATE, 14, a="middle")
        for j, (key, c, title) in enumerate(
            [("raw", RAW, "Raw visit"), ("change", DELTA, "Change")]
        ):
            pair = rows[key]["estimates"]["M-L"]
            learned = pair["estimates"]["light"]
            for k, val in enumerate(pair["observed"]):
                x = 180 + k * 143 + 28 * j
                y = project(val)
                y2 = project(learned["mean"][k])
                dx = 6 if abs(y - y2) < 14 else 0
                line(x - dx, y, x + dx, y2, c, 2)
                dot(x - dx, y, c, False)
                dot(x + dx, y2, c, True)
            row = learned["first_two"]
            gap = row["minus_zero"]
            low, high = row["refitted_interval"]
            y = top + 35 + j * 76
            text(586, y - 3, title, c, 16, 700)
            text(586, y + 19, signed(gap) + " " + unit, c, 16)
            for win, n, color in [
                ("refitted_interval", 3, c),
                ("held_out_interval", 6, c),
            ]:
                x1, x2 = [x0 + v / lim * span / 2 for v in row[win]]
                line(x1, y, x2, y, color, n)
            dot(x0 + gap / lim * span / 2, y, c, False)
            text(
                x0,
                y + 25,
                f"Refit  [{signed(low)}, {signed(high)}]",
                SLATE,
                14,
                a="middle",
            )
        if not i:
            line(34, top + 199, 1066, top + 199)
    art.append('<rect x="0" y="561" width="1100" height="67" fill="#f0f6f7"/>')
    dot(41, 583, INK, False)
    text(57, 589, "Observed", INK, 15)
    dot(162, 583, INK, True)
    text(178, 589, "Predicted", INK, 15)
    text(34, 612, "Each bar connects two estimates at one time.", SLATE, 14)
    text(
        451,
        589,
        "Below zero favors pace. Mean absolute error at 60 and 120 min.",
        INK,
        15,
        600,
    )
    text(
        451,
        612,
        "95% person resampling intervals  ·  Thick holds fits fixed  ·  Thin refits each time",
        SLATE,
        14,
    )
    return "\n".join([*art, "</svg>", ""])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if FIGURE.read_text() != render():
            raise ValueError("Rebuild breaks.svg")
    else:
        FIGURE.write_text(render())
