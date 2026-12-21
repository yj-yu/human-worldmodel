"""Change in glucose MAE when the encoding or the timestamps change."""

from __future__ import annotations

from html import escape
from pathlib import Path

if __package__:
    from .meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL
else:
    from meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL

PLOT = Path(__file__).with_name("delay.svg")


def render(doc):
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="700" viewBox="0 0 1160 700" role="img" aria-labelledby="lagHead lagDesc">',
        '<title id="lagHead">Glucose prediction at meal origins in Brno and Duke</title>',
        '<desc id="lagDesc">Adding delayed features had no clear advantage. Moving future meals fifteen minutes later increased average error in Brno but reduced it in Duke. The meaning of diary times may differ across studies.</desc>',
        '<rect width="1160" height="700" rx="16" fill="#f9fbfd"/><g font-family="DejaVu Sans, sans-serif">',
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
        return 574 + 245 * x

    text(
        36, 50, "Changing meal times had opposite effects in two cohorts", 29, INK, 700
    )
    text(
        36,
        86,
        "Change in mean absolute glucose error (mg/dL) across 30, 60 and 120 minutes, with each person weighted equally",
        16,
        SUB,
    )
    line(36, 110, 1124, 110)
    text(36, 148, "Change under test", 16, SUB, 700)
    text(266, 148, "Cohort", 16, SUB, 700)
    text(375, 148, "Lower error", 16, TEAL, 700)
    text(770, 148, "Higher error", 16, ORANGE, 700, "end")
    text(802, 148, "Difference [95% interval]", 16, SUB, 700)
    text(1124, 148, "Improved", 16, SUB, 700, "end")
    for v in [-0.8, -0.4, 0, 0.4, 0.8]:
        x = pos(v)
        line(x, 170, x, 504, SUB if v == 0 else GRID, 1.4 if v == 0 else 1)
        text(x, 530, sign(v) if v else "0", 15, SUB, 400, "middle")
    for i, (label, ref, k) in enumerate(
        [
            ("Delayed inputs", "vs original model", "delay_F-original_F"),
            ("Delayed inputs", "vs instant control", "delay_F-instant_F"),
            ("Meals 15 min later", "vs diary time¹", "delay_lag15-delay_F"),
        ]
    ):
        top = 168 + 114 * i
        if i:
            line(36, top, 1124, top)
        text(36, top + 51, label, 18, INK, 700)
        text(36, top + 78, ref, 16, SUB)
        for j, (site, c) in enumerate([("brno", SUB), ("duke", TEAL)]):
            primary = i == 0 and j == 1
            meal = doc[site]["meal"]
            row = meal["glucose"]["changes"][k]
            y = top + 35 + 42 * j
            lo, hi = row["limits"]
            v = row["change"]
            text(266, y + 6, site.title(), 17, c, 700)
            text(
                802,
                y + 6,
                f"{sign(v)}  [{sign(lo)}, {sign(hi)}]",
                16,
                c,
                700 if primary else 400,
            )
            text(
                1124,
                y + 6,
                f"{row['improved']} / {meal['people']}",
                16,
                c,
                700 if primary else 400,
                "end",
            )
            line(pos(lo), y, pos(hi), y, c, 2.8)
            for x in (pos(lo), pos(hi)):
                line(x, y - 5, x, y + 5, c, 2)
            x = pos(v)
            if primary:
                out.append(f'<path d="M{x:.2f} {y - 9}l9 9 -9 9 -9 -9Z" fill="{c}"/>')
            else:
                out.append(
                    f'<circle cx="{x:.2f}" cy="{y}" r="6" fill="white" stroke="{c}" stroke-width="3"/>'
                )
    line(36, 556, 1124, 556)
    text(36, 591, "◆   Primary comparison", 17, TEAL, 700)
    text(
        287,
        591,
        "Brno held out by person   /   Duke held out by site   /   intervals resample people",
        16,
        SUB,
    )
    text(
        36,
        630,
        "¹ The last two rows use the same delayed weights. Shifting a future meal can put it beyond the prediction window.",
        16,
        SUB,
    )
    text(
        36,
        660,
        "These retrospective comparisons cannot distinguish reporting time from absorption or sensor delay.",
        16,
        SUB,
    )
    return "\n".join([*out, "</g></svg>", ""])
