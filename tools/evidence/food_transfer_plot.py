"""Summary figure for prediction with and without both test foods."""

from __future__ import annotations

from html import escape
from pathlib import Path

if __package__:
    from .meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET
else:
    from meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET

PLOT = Path(__file__).with_name("food_transfer.svg")


def render(doc):
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 882" width="1120" height="882" role="img" aria-labelledby="ftTitle ftDesc">',
        '<title id="ftTitle">Does a nutrition label help predict differences between unfamiliar foods?</title>',
        '<desc id="ftDesc">Extra label information helped when the test foods appeared in other people. The advantage was absent when both foods were held out. Removing one recipe changed results. A secondary analysis fixes training size at five food types.</desc>',
        '<rect width="1120" height="882" rx="14" fill="#fafcfe"/><g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, msg, n=15, c=INK, w=400, a="start"):
        out.append(
            f'<text x="{x:.2f}" y="{y}" fill="{c}" font-size="{n}" font-weight="{w}" text-anchor="{a}">{escape(msg)}</text>'
        )

    def line(x, y, u, v, c=GRID, w=1):
        out.append(
            f'<path d="M{x:.2f} {y}L{u:.2f} {v}" fill="none" stroke="{c}" stroke-width="{w}"/>'
        )

    def signed(v):
        return f"{v:+.2f}".replace("-", "−")

    def point(x, y, c, r=5):
        out.append(f'<circle cx="{x:.2f}" cy="{y}" r="{r}" fill="{c}"/>')

    def scale(v):
        return 536 + v * 88

    def axis(y, y2):
        for t in range(-3, 4):
            line(
                scale(t), y, scale(t), y2, SUB if t == 0 else GRID, 1.6 if t == 0 else 1
            )
            text(scale(t), y - 11, str(t).replace("-", "−"), 14, SUB, 500, "middle")
        text(1083, y - 11, "Change   [interval]", 14, SUB, 600, "end")

    def interval(y, name, item, col=VIOLET):
        lo, hi = item["limits"]
        v = item["delta"]
        text(36, y, name, 15, INK, 600)
        line(scale(lo), y - 5, scale(hi), y - 5, col, 2.2)
        for x in (lo, hi):
            line(scale(x), y - 11, scale(x), y + 1, col, 1.8)
        point(scale(v), y - 5, col, 6)
        text(
            1083, y, f"{signed(v)}   [{signed(lo)}, {signed(hi)}]", 15, col, 600, "end"
        )

    text(34, 45, "Can a model compare two foods it has never seen?", 28, INK, 700)
    text(
        34,
        76,
        "Error for the difference in glucose changes   ·   Label minus available carbohydrate   ·   mg/dL",
        16,
        SUB,
    )
    line(34, 99, 1086, 99)
    text(34, 136, "A    Predicting two responses in a new participant", 20, INK, 700)
    text(
        34,
        166,
        "Negative values favor adding fat, protein, fiber ratio and sugars. Each person has equal weight.",
        15,
        SUB,
    )
    axis(213, 328)
    for j, (k, name, col) in enumerate(
        [
            ("wu", "Both foods held out¹", ORANGE),
            ("familiar", "Both foods in training", TEAL),
            ("hall", "Hall breakfasts", VIOLET),
        ]
    ):
        interval(238 + 39 * j, name, doc[k]["minusAvailable"]["label"], col)
    text(
        34,
        358,
        "¹ Primary test, 36 people, 278 pairs. The Hall release contributes 16 people and 24 pairs, with frozen Wu weights.",
        14,
        SUB,
    )
    line(34, 380, 1086, 380)
    text(34, 417, "B    Fix the number of training foods at five", 20, INK, 700)
    text(
        34,
        447,
        "Post hoc check on the same Wu pairs. We averaged errors over every eligible training subset.",
        15,
        SUB,
    )
    groups = doc["postHocMatched"]["includedTestFoods"]
    axis(493, 610)
    for j, (name, col) in enumerate(
        [
            ("Neither test food", ORANGE),
            ("One test food", VIOLET),
            ("Both test foods", TEAL),
        ]
    ):
        interval(519 + 39 * j, name, groups[str(j)]["labelMinusAvailable"], col)
    line(34, 632, 1086, 632)
    text(
        34,
        668,
        "C    Repeat the primary test after deleting one food throughout",
        20,
        INK,
        700,
    )
    text(
        34,
        697,
        "Four foods left for fitting. Excluding bread or berries shifts the estimate in opposite directions.",
        15,
        SUB,
    )
    for j, (key, entry) in enumerate(doc["remove"].items()):
        x = 115 + 148 * j
        text(x, 736, key, 15, INK, 600, "middle")
        v = entry["labelMinusAvailable"]["delta"]
        color = TEAL if v < 0 else ORANGE
        line(x - 66, 768, x + 66, 768, GRID, 3)
        line(x, 762, x, 774, SUB, 1.5)
        line(x, 768, x + v * 39, 768, color, 3)
        point(x + v * 39, 768, color, 5.4)
        text(x, 802, signed(v), 16, color, 700, "middle")
    line(34, 823, 1086, 823)
    text(
        34,
        855,
        "Bars in A and B show the middle 95% of participant resamples with fixed fits. The seven recipes are held fixed.",
        14,
        SUB,
    )
    out.append("</g></svg>")
    return "\n".join(out) + "\n"
