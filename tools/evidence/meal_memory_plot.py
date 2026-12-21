"""Aggregate-only summary of the cross-person negative control."""

from __future__ import annotations

from html import escape
from pathlib import Path

if __package__:
    from .meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET
else:
    from meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET

PLOT = Path(__file__).with_name("meal_memory.svg")


def render(doc):
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 822" width="1120" height="822" role="img" aria-labelledby="mmTitle mmDesc">',
        '<title id="mmTitle">Does the model need the right person’s earlier meals?</title>',
        '<desc id="mmDesc">After three meals in Brno, learning on the recipient reduced error relative to using another person’s history but failed to beat predicting no difference. Differences varied with the evaluation window.</desc>',
        '<rect width="1120" height="822" rx="14" fill="#fafcfe"/><g font-family="DejaVu Sans, sans-serif">',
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

    text(34, 45, "Does the model need the right person’s earlier meals?", 28, INK, 700)
    text(
        34,
        77,
        "Error in predicting the difference between the next two meals   ·   Glucose change at 60 and 120 minutes",
        16,
        SUB,
    )
    line(34, 99, 1086, 99)
    text(
        34,
        138,
        "A    Brno   /   Learn from meals 1–3 and predict meal 5 minus meal 4",
        20,
        INK,
        700,
    )
    row = doc["brno"]["after3"]
    text(
        34,
        169,
        f"{row['people']} people, {row['trials']} recordings. Mean absolute error in mg/dL. Lower is better.",
        15,
        SUB,
    )

    def x(v):
        return 320 + (v - 18) * 61

    for t in range(18, 28):
        line(x(t), 207, x(t), 374)
        text(x(t), 197, str(t), 14, SUB, 400, "middle")
    text(1082, 197, "People improved¹", 14, SUB, 600, "end")
    for j, (name, title, col) in enumerate(
        [
            ("population", "Frozen population", SUB),
            ("other_adaptive", "Another person", ORANGE),
            ("scale", "Own history, scale only", VIOLET),
            ("adaptive", "Own history, adaptive", TEAL),
            ("zero", "Zero difference", INK),
        ]
    ):
        y = 226 + j * 34
        value = row["metrics"][name]["mae"]
        text(36, y, title, 16, col, 600)
        line(x(18), y - 5, x(value), y - 5, col, 2.2)
        point(x(value), y - 5, col, 6)
        text(x(value) + 15, y, f"{value:.2f}", 16, col, 700)
        suffix = (
            "—"
            if name == "adaptive"
            else str(row["minus"]["adaptive"][name]["mae"]["improved"])
            + " / "
            + str(row["people"])
        )
        text(1082, y, suffix, 15, col, 600, "end")

    text(
        34,
        401,
        "¹ People with lower error using their own adaptive model than the method on this row.",
        14,
        SUB,
    )
    line(34, 424, 1086, 424)
    text(34, 463, "B    How much did matching the person help?", 20, INK, 700)
    text(
        34,
        493,
        "Own minus other history for the adaptive model. Negative values favor matching.",
        15,
        SUB,
    )

    def sx(v):
        return 627 + v * 40

    for t in range(-8, 5, 2):
        line(sx(t), 535, sx(t), 705, SUB if t == 0 else GRID, 1.6 if t == 0 else 1)
        text(sx(t), 525, str(t).replace("-", "−"), 14, SUB, 400, "middle")
    text(1082, 525, "Change   [interval]", 14, SUB, 600, "end")
    for j, (site, step, label) in enumerate(
        [
            ("brno", "after3", "Brno · 3 meals²"),
            ("brno", "after6", "Brno · 6 meals"),
            ("duke", "after3", "Duke · 3 meals"),
            ("duke", "after6", "Duke · 6 meals"),
        ]
    ):
        row = doc[site][step]
        record = row["minus"]["adaptive"]["other_adaptive"]["mae"]
        v = record["delta"]
        lo, hi = record["limits"]
        col = TEAL if j == 0 else VIOLET
        y = 557 + j * 43
        text(34, y, label, 16, INK, 600)
        text(192, y, f"{row['people']} people", 15, SUB)
        line(sx(lo), y - 5, sx(hi), y - 5, col, 2.2)
        for s in (lo, hi):
            line(sx(s), y - 11, sx(s), y + 1, col, 1.8)
        point(sx(v), y - 5, col, 6)
        text(
            1082, y, f"{signed(v)}   [{signed(lo)}, {signed(hi)}]", 15, col, 600, "end"
        )
    text(
        34,
        735,
        "² Primary comparison. Longer histories change which recordings and which target meals can be scored.",
        14,
        SUB,
    )
    line(34, 756, 1086, 756)
    text(
        34,
        788,
        "Intervals show the middle 95% of recipient resamples with fixed models and donors. BUT CGM and BIG IDEAs Lab.",
        14,
        SUB,
    )
    out.append("</g></svg>")
    return "\n".join(out) + "\n"
