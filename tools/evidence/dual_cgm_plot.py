"""Paired changes in prediction error, drawn from public aggregates."""

from __future__ import annotations

from html import escape
from pathlib import Path

if __package__:
    from .meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET
else:
    from meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET

PLOT = Path(__file__).with_name("dual_cgm.svg")


def render(report):
    n = report["primary"]["people"]
    count = report["primary"]["pairs"]
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="726" viewBox="0 0 1160 726" role="img" aria-labelledby="dcHead dcDesc">',
        '<title id="dcHead">Can a learned breakfast difference survive a sensor switch?</title>',
        '<desc id="dcDesc">For 32 people, copying earlier sensor curves reduced the error of each meal but increased error of the contrast. Partial retention had little effect on the contrast.</desc>',
        '<rect width="1160" height="726" rx="16" fill="#f9fbfd"/><g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, s, size=16, color=INK, weight=400, anchor="start"):
        out.append(
            f'<text x="{x:.1f}" y="{y}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" fill="{color}">{escape(s)}</text>'
        )

    def line(x, y, u, v, c=GRID, w=1):
        out.append(
            f'<path d="M{x:.1f} {y}L{u:.1f} {v}" fill="none" stroke-width="{w}" stroke="{c}"/>'
        )

    def sign(v, d=2):
        return f"{v:+.{d}f}".replace("-", "−")

    text(
        36, 47, "Copying helped predict one meal but hurt the comparison", 29, INK, 700
    )
    text(
        36,
        81,
        f"CGMacros   /   {n} people   /   {count} repeated breakfast pairs   /   Equal weight per person",
        17,
        SUB,
    )
    line(36, 106, 1124, 106)
    text(36, 141, "Change in MAE relative to the group mean   (mg/dL)", 20, INK, 700)
    text(1124, 140, "Lower favors personal history", 16, TEAL, 600, "end")
    text(36, 185, "Update", 15, SUB, 700)
    text(162, 185, "Sensor¹", 15, SUB, 700)
    text(1119, 185, "Change     [95% interval]", 15, SUB, 700, "end")

    def scale(v):
        return 292 + (v + 21) * 16.6

    for tick in range(-20, 11, 5):
        x = scale(tick)
        line(x, 199, x, 573, SUB if tick == 0 else GRID, 1.7 if tick == 0 else 1)
        text(
            x,
            185,
            str(tick).replace("-", "−"),
            15,
            INK if tick == 0 else SUB,
            600 if tick == 0 else 400,
            "middle",
        )
    for j, (task, label) in enumerate(
        [("meal", "Each meal"), ("contrast", "Alternative minus reference")]
    ):
        top = 223 + j * 197
        text(36, top, label, 18, INK, 700)
        for i, (method, device) in enumerate(
            [
                ("copy", "same"),
                ("copy", "switched"),
                ("shrink", "same"),
                ("shrink", "switched"),
            ]
        ):
            y = top + 33 + i * 35
            primary = j == 1 and i == 3
            row = report["scores"][task][method][device + "VsMean"]
            change = row["change"]
            lo, hi = row["limits"]
            color = TEAL if hi < 0 else ORANGE if lo > 0 else VIOLET
            text(
                36,
                y + 5,
                "Copy" if method == "copy" else "Keep 23%",
                16,
                INK,
                700 if primary else 400,
            )
            text(
                162,
                y + 5,
                "Same" if device == "same" else "Switched",
                16,
                INK,
                700 if primary else 400,
            )
            line(scale(lo), y, scale(hi), y, color, 2.7)
            for x in [scale(lo), scale(hi)]:
                line(x, y - 5, x, y + 5, color, 2)
            x = scale(change)
            if device == "same":
                out.append(
                    f'<circle cx="{x:.1f}" cy="{y}" r="6.3" fill="white" stroke="{color}" stroke-width="3"/>'
                )
            else:
                out.append(
                    f'<path d="M{x:.1f} {y - 8}l8 8 -8 8 -8 -8Z" fill="{color}"/>'
                )
            text(908, y + 5, sign(change, 3 if primary else 2), 16, color, 700, "end")
            text(1119, y + 5, f"[ {sign(lo)},  {sign(hi)} ]", 15, INK, 400, "end")
        if j == 0:
            line(36, 392, 1124, 392)
    line(36, 599, 1124, 599)
    text(
        36,
        630,
        "Primary test   /   Keep 23% of the earlier deviation, then switch sensors to score the later difference.",
        17,
        VIOLET,
        700,
    )
    text(
        36,
        661,
        "¹ Same or switched from history to evaluation. Both directions use the same meals and average losses.",
        16,
        SUB,
    )
    text(
        36,
        690,
        "Eight times from 15 to 120 min. Intervals resample participants with predictions held fixed.",
        16,
        SUB,
    )
    out.append("</g></svg>")
    return "\n".join(out) + "\n"
