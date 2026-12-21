"""Participant-weighted changes at each transfer, conditional intervals."""

from __future__ import annotations

from html import escape
from pathlib import Path

if __package__:
    from .meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET
else:
    from meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET

PLOT = Path(__file__).with_name("meal_common.svg")


def render(doc):
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="746" viewBox="0 0 1160 746" role="img" aria-labelledby="mcHead mcDesc">',
        '<title id="mcHead">Does a shared personal adjustment transfer to a different meal?</title>',
        '<desc id="mcDesc">Across CGMacros devices the shared adjustment increased the mean absolute error for later lunches. It helped on repeated breakfasts relative to a recipe-only update. Results differed with a nutrient-only reference.</desc>',
        '<rect width="1160" height="746" rx="14" fill="#f9fbfd"/><g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, label, size=16, c=INK, w=400, a="start"):
        out.append(
            f'<text x="{x:.2f}" y="{y}" font-size="{size}" font-weight="{w}" text-anchor="{a}" fill="{c}">{escape(label)}</text>'
        )

    def line(x, y, u, v, c=GRID, w=1):
        out.append(
            f'<path d="M{x:.2f} {y}L{u:.2f} {v}" fill="none" stroke="{c}" stroke-width="{w}"/>'
        )

    def sign(x):
        return f"{x:+.2f}".replace("-", "−")

    def pos(x):
        return 595 + 18 * x

    text(
        36,
        47,
        "A common adjustment helped on repeats and hurt on new lunches",
        27,
        INK,
        700,
    )
    text(
        36,
        81,
        "Change in single-meal MAE   /   mg/dL   /   95% intervals from resampling people, with predictions fixed",
        17,
        SUB,
    )
    line(36, 106, 1124, 106)
    text(36, 144, "History → target", 16, SUB, 700)
    text(310, 144, "N", 16, SUB, 700, "end")
    text(923, 144, "Change", 16, SUB, 700, "end")
    text(1124, 144, "95% interval", 16, SUB, 700, "end")
    for tick in range(-12, 13, 4):
        x = pos(tick)
        line(x, 157, x, 591, SUB if not tick else GRID, 1.6 if not tick else 1)
        text(
            x,
            144,
            str(tick).replace("-", "−"),
            15,
            INK if not tick else SUB,
            600,
            "middle",
        )
    groups = [
        (
            192,
            "A    Different lunches, relative to the site's recipe averages",
            [
                ("primary", "Switch sensors", "switched"),
                ("primary", "Keep sensor", "same"),
                ("excludeFromReference", "Exclude earlier group¹", "switched"),
            ],
        ),
        (
            363,
            "B    Repeated breakfasts, relative to retaining 23% per recipe",
            [
                ("repeated", "Switch sensors", "switched"),
                ("repeated", "Keep sensor", "same"),
            ],
        ),
        (
            495,
            "C    Unfamiliar meals, relative to a nutrient model",
            [("brno", "Brno", None), ("duke", "Duke", None)],
        ),
    ]
    for top, title, rows in groups:
        out.append(
            f'<rect x="28" y="{top - 25}" width="1104" height="34" rx="6" fill="#e7eff5"/>'
        )
        text(36, top, title, 18, INK, 700)
        for i, (key, tag, side) in enumerate(rows):
            row = doc[key]
            primary = key == "primary" and side == "switched"
            v = (
                row[side]["level"]["comparison"]
                if side
                else row["level"]["commonVsPopulation"]
            )
            lo, hi = v["limits"]
            c = ORANGE if lo > 0 else TEAL if hi < 0 else VIOLET
            y = top + 35 + i * 40
            text(36, y + 5, tag, 16, INK, 700 if primary else 400)
            text(
                310, y + 5, str(row["people"]), 16, INK, 700 if primary else 400, "end"
            )
            text(923, y + 5, sign(v["change"]), 17, c, 700, "end")
            text(1124, y + 5, f"[ {sign(lo)},  {sign(hi)} ]", 15, INK, 400, "end")
            line(pos(lo), y, pos(hi), y, c, 2.6)
            for x in (pos(lo), pos(hi)):
                line(x, y - 5, x, y + 5, c, 2)
            x = pos(v["change"])
            if primary:
                out.append(f'<path d="M{x:.2f} {y - 9}l9 9 -9 9 -9 -9Z" fill="{c}"/>')
            else:
                out.append(
                    f'<circle cx="{x:.2f}" cy="{y}" r="6.4" fill="white" stroke="{c}" stroke-width="3"/>'
                )
    line(36, 608, 1124, 608)
    text(36, 641, "Lower favors the shared update", 17, TEAL, 700)
    text(1124, 641, "Higher favors the reference", 17, ORANGE, 700, "end")
    text(
        36,
        677,
        "Diamond = primary test. A and B use two CGMacros sensors, 15–120 min. C uses 60 and 120 min only.",
        16,
        SUB,
    )
    text(
        36,
        707,
        "¹ Removes previous development participants from the recipe averages as well as the test group.",
        16,
        SUB,
    )
    return "\n".join([*out, "</g></svg>", ""])
