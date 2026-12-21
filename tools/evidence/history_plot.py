"""The meaning of a masked input depends on how the reference was trained."""

from __future__ import annotations

import math
from html import escape
from pathlib import Path

if __package__:
    from .meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL
else:
    from meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL

PLOT = Path(__file__).with_name("history.svg")


def render(doc):
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="822" viewBox="0 0 1180 822" role="img" aria-labelledby="histTitle histDesc">',
        '<title id="histTitle">Two hours of glucose versus the final reading</title>',
        '<desc id="histDesc">At 60 minutes, the full model scores much better than when the same weights receive just the final glucose. The difference is smaller when training each model on the available history. Substituting earlier matched paths has different results across cohorts.</desc>',
        '<rect width="1180" height="822" rx="16" fill="#f9fbfd"/><g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, s, size=16, color=INK, bold=False, anchor="start"):
        out.append(
            f'<text x="{x:.2f}" y="{y}" font-size="{size}" fill="{color}" font-weight="{700 if bold else 400}" text-anchor="{anchor}">{escape(s)}</text>'
        )

    def line(x, y, u, v, color=GRID, stroke=1):
        out.append(
            f'<path d="M{x:.2f} {y}L{u:.2f} {v}" fill="none" stroke="{color}" stroke-width="{stroke}"/>'
        )

    def sign(x):
        return f"{x:+.2f}".replace("-", "−")

    entries = [
        ("Last reading only", "Refitted from scratch", "H_all", doc["recent"]),
        ("Last reading only", "Masked only at test", "H_all", "test_only"),
        ("Another occasion", "Similar final glucose", "near_matches", "exchanged"),
        ("Another occasion", "Exact final glucose", "exact_matches", "exchanged"),
    ]
    limits = [
        doc[site][group]["differences"][key]["glucose"][1]["limits"]
        for _, _, group, key in entries
        for site in ("brno", "duke")
    ]
    left = min(-1, math.floor(min(lo for lo, hi in limits)))
    right = max(1, math.ceil(max(hi for lo, hi in limits)))

    def x(v):
        return 405 + 490 * (v - left) / (right - left)

    text(38, 50, "How much does the earlier glucose trajectory help?", 31, INK, True)
    text(
        38,
        85,
        "Full history minus reference  /  60-minute glucose MAE in mg/dL  /  all pulse readings kept  /  future logs hidden",
        17,
        SUB,
    )
    line(38, 107, 1142, 107)
    text(38, 142, "Reference", 17, SUB, True)
    text(302, 142, "Study", 17, SUB, True)
    text(404, 142, "Full history better", 15, TEAL, True)
    text(898, 142, "Worse", 15, ORANGE, True, "end")
    text(939, 142, "Change [95% limits]", 16, SUB, True)
    for t in range(left, right + 1):
        line(x(t), 164, x(t), 618, SUB if t == 0 else GRID, 1.4 if t == 0 else 1)
        text(
            x(t),
            644,
            "0" if not t else str(t).replace("-", "−"),
            15,
            SUB,
            False,
            "middle",
        )
    for i, (a, b, group, key) in enumerate(entries):
        top = 165 + i * 114
        if i:
            line(38, top, 1142, top)
        text(38, top + 48, a, 18, INK, True)
        text(38, top + 76, b, 16, SUB)
        for j, (site, c) in enumerate([("brno", SUB), ("duke", TEAL)]):
            v = doc[site][group]["differences"][key]["glucose"][1]
            center = v["change"]
            lo, hi = v["limits"]
            if not left <= lo <= center <= hi <= right:
                raise ValueError("Update the plot bounds")
            y = top + 35 + j * 42
            text(302, y + 6, site.title(), 16, c, True)
            text(
                939,
                y + 6,
                f"{sign(center)} [{sign(lo)}, {sign(hi)}]",
                16,
                c,
                j == 1 and i == 0,
            )
            line(x(lo), y, x(hi), y, c, 3)
            for pos in [x(lo), x(hi)]:
                line(pos, y - 5, pos, y + 5, c, 2)
            if j == 1 and i == 0:
                out.append(
                    f'<path d="M{x(center):.2f} {y - 10}l10 10 -10 10 -10 -10Z" fill="{c}"/>'
                )
            else:
                out.append(
                    f'<circle cx="{x(center):.2f}" cy="{y}" r="6" stroke="{c}" stroke-width="3" fill="#fff"/>'
                )
    line(38, 670, 1142, 670)
    text(38, 706, "◆  Primary comparison", 17, TEAL, True)
    text(
        285,
        706,
        "Each person contributes equally. Intervals resample people, holding model weights fixed.",
        16,
        SUB,
    )
    for j, group in enumerate(["H_all", "near_matches", "exact_matches"]):
        title = ["Eligible origins", "Similar final glucose", "Exact final glucose"][j]

        def number(site, group=group):
            return f"{doc[site][group]['origins']:,}"

        text(38 + j * 377, 757, title, 16, INK, True)
        text(
            38 + j * 377,
            785,
            "Brno " + number("brno") + "   /   Duke " + number("duke"),
            16,
            SUB,
        )
    return "\n".join([*out, "</g></svg>", ""])
