"""Render the documented repeat comparison using only aggregate scores."""

from __future__ import annotations

from html import escape
from pathlib import Path

PLOT = Path(__file__).with_name("meal_repeats.svg")
INK = "#142d41"
SUB = "#52697c"
GRID = "#dbe5ec"
TEAL = "#007267"
ORANGE = "#ac4612"
VIOLET = "#7550ae"


def render(doc):
    table = doc["results"]
    entries = [
        ("wu", "Seven foods"),
        ("hall", "Three breakfasts"),
        ("rice", "Rice with preloads"),
    ]
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 854" width="1120" height="854" role="img" aria-labelledby="rtitle rdesc">',
        '<title id="rtitle">How much of the first response should the model remember?</title>',
        '<desc id="rdesc">In three tests, directly copying previous glucose changes reduced error for separate meals but increased error for their difference. Partial adjustments were smaller. The interval for the primary comparison crosses zero.</desc>',
        '<rect width="1120" height="854" rx="14" fill="#fafcfe"/><g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, msg, n=15, c=INK, w=400, a="start"):
        out.append(
            f'<text x="{x:.2f}" y="{y}" fill="{c}" font-size="{n}" font-weight="{w}" text-anchor="{a}">{escape(msg)}</text>'
        )

    def line(x, y, u, v, c=GRID, w=1, dash="none"):
        out.append(
            f'<path d="M{x:.2f} {y}L{u:.2f} {v}" fill="none" stroke="{c}" stroke-width="{w}" stroke-dasharray="{dash}"/>'
        )

    def signed(v):
        return f"{v:+.2f}".replace("-", "−")

    def point(x, y, c, r=5):
        out.append(f'<circle cx="{x:.2f}" cy="{y}" r="{r}" fill="{c}"/>')

    text(
        34, 44, "How much of the first response should a model remember?", 27, INK, 700
    )
    text(
        34,
        76,
        "Error change in mg/dL   ·   Lower is better   ·   Each person has equal weight",
        16,
        SUB,
    )
    line(34, 97, 1086, 97)
    text(
        34,
        135,
        "A    Predicting the difference between two meals on repeat tests",
        20,
        INK,
        700,
    )
    text(
        34,
        164,
        "Paired differences in mean absolute error. Bars span the middle 95% of person resamples.",
        15,
        SUB,
    )

    def sx(v):
        return 405 + (v + 5) * 25

    for tick in range(-4, 15, 2):
        line(
            sx(tick),
            204,
            sx(tick),
            536,
            SUB if tick == 0 else GRID,
            1.5 if tick == 0 else 1,
        )
        text(sx(tick), 195, str(tick).replace("-", "−"), 13, SUB, 400, "middle")
    text(1085, 195, "Change   [interval]", 14, SUB, 600, "end")

    for j, (key, label) in enumerate(entries):
        row = table[key]
        y = 222 + 112 * j
        text(34, y, label, 16, INK, 700)
        text(34, y + 25, f"{row['people']} people", 14, SUB)
        text(34, y + 46, f"{row['pairs']} pairs", 14, SUB)
        for h, (k, b, n, color) in enumerate(
            [
                ("both", "scale", "Detail vs scale¹", VIOLET),
                ("shrink", "mean", "Shrink vs mean", TEAL),
                ("copy", "mean", "Copy vs mean", ORANGE),
            ]
        ):
            z = row["minus"][k][b]
            v = z["delta"]
            lo, hi = z["limits"]
            yy = y + h * 30
            text(218, yy, n, 14, color, 600)
            line(sx(lo), yy - 5, sx(hi), yy - 5, color, 2)
            for q in (lo, hi):
                line(sx(q), yy - 10, sx(q), yy, color, 1.8)
            point(sx(v), yy - 5, color)
            text(
                1085,
                yy,
                f"{signed(v)}   [{signed(lo)}, {signed(hi)}]",
                14,
                color,
                600,
                "end",
            )
        if j < 2:
            line(34, y + 79, 1086, y + 79)

    text(
        34,
        557,
        "¹ Adding food-specific detail to the scale model. The first row is the primary comparison.",
        14,
        SUB,
    )
    line(34, 575, 1086, 575)
    text(
        34,
        611,
        "B    Copying the first curves can help each level and hurt their difference",
        20,
        INK,
        700,
    )
    text(
        34,
        638,
        "Copy minus the condition mean, using identical pairs and time points",
        15,
        SUB,
    )
    text(704, 638, "Meal levels", 14, TEAL, 600)
    point(690, 633, TEAL)
    text(878, 638, "Difference", 14, ORANGE, 600)
    point(864, 633, ORANGE)

    def bx(v):
        return 259 + (v + 3) * 66

    for tick in (-3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9):
        line(
            bx(tick),
            658,
            bx(tick),
            779,
            SUB if tick == 0 else GRID,
            1.5 if tick == 0 else 1,
        )
        text(bx(tick), 797, str(tick).replace("-", "−"), 13, SUB, 400, "middle")
    for j, (key, label) in enumerate(entries):
        row = table[key]["metrics"]
        y = 681 + 40 * j
        text(34, y, label, 16, INK, 600)
        a, b = [row["copy"][m] - row["mean"][m] for m in ("levelMAE", "mae")]
        line(bx(a), y - 5, bx(b), y - 5, "#9eb1c3", 2.7)
        point(bx(a), y - 5, TEAL, 6)
        point(bx(b), y - 5, ORANGE, 6)
        text(bx(a) - 13, y, signed(a), 15, TEAL, 700, "end")
        text(bx(b) + 13, y, signed(b), 15, ORANGE, 700)
    text(
        34,
        833,
        "Wu et al. 2025 and Hall et al. 2018   ·   Replicate 1 to 2   ·   Rice reuses participants from the first study",
        14,
        SUB,
    )
    out.append("</g></svg>")
    return "\n".join(out) + "\n"
