"""Visualize same and switched label comparisons from aggregate scores only."""

from __future__ import annotations

from html import escape
from pathlib import Path

if __package__:
    from .meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET
else:
    from meal_repeats_plot import GRID, INK, ORANGE, SUB, TEAL, VIOLET

PLOT = Path(__file__).with_name("history_sensor.svg")


def render(doc):
    table = doc["paired"]["all"]
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="830" viewBox="0 0 1180 830" role="img" aria-labelledby="dsTitle dsDesc">',
        '<title id="dsTitle">Glucose history and the choice of scoring device</title>',
        '<desc id="dsDesc">A longer history reduced 60-minute glucose error on the same device. This advantage was smaller when scoring changes on the other device, and reversed when scoring absolute levels. At one hour, predicting zero change beat both learned models for changes.</desc>',
        '<rect width="1180" height="830" rx="18" fill="#f9fbfd"/><g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, value, size=16, c=INK, bold=False, anchor="start"):
        out.append(
            f'<text x="{x:.2f}" y="{y}" text-anchor="{anchor}" fill="{c}" font-size="{size}" font-weight="{700 if bold else 400}">{escape(value)}</text>'
        )

    def line(x, y, u, v, c=GRID, w=1):
        out.append(
            f'<path d="M{x:.2f} {y}L{u:.2f} {v}" fill="none" stroke="{c}" stroke-width="{w}"/>'
        )

    def sign(v):
        return f"{v:+.2f}".replace("-", "−")

    def project(v):
        if not -2 <= v <= 2:
            raise ValueError("Update device scale")
        return 590 + v * 134

    def interval(row):
        lo, hi = row["limits"]
        return f"{sign(row['mean'])} [{sign(lo)}, {sign(hi)}]"

    text(38, 51, "The same forecast, three ways to score it", 32, INK, True)
    text(
        38,
        87,
        f"60-minute glucose MAE in mg/dL   /   CGMacros   /   {table['people']} people   /   {table['origins']:,} paired windows   /   no future logs",
        17,
        SUB,
    )
    line(38, 111, 1142, 111)
    text(38, 154, "Two hours of glucose minus the last reading", 22, INK, True)
    text(
        38,
        185,
        "Both GRUs were trained in Brno. Each sees the same pulse, clock and prior meals.",
        16,
        SUB,
    )
    label = "g120p120_minus_g5p120"
    change = table["increment"][0]
    level = table["absolute"][0]
    entries = [
        ("Same device", "Level or change", change, "same", TEAL),
        ("Other device", "Change from own baseline", change, "switched", VIOLET),
        ("Other device", "Absolute level", level, "switched", ORANGE),
    ]
    text(322, 228, "Longer history better", 16, TEAL, True)
    text(858, 228, "Worse", 16, ORANGE, True, "end")
    text(913, 228, "Change [95% limits]", 16, SUB, True)
    for t in range(-2, 3):
        x = project(t)
        line(x, 248, x, 450, SUB if t == 0 else GRID, 1.5 if t == 0 else 1)
        text(x, 475, str(t).replace("-", "−"), 15, SUB, False, "middle")
    for i, (a, b, row, kind, c) in enumerate(entries):
        v = row["change"][label]["by_pair"][kind]
        y = 278 + i * 70
        text(38, y - 1, a, 18, INK, True)
        text(38, y + 22, b, 16, SUB)
        x = project(v["mean"])
        u, w = map(project, v["limits"])
        line(u, y, w, y, c, 3)
        for z in [u, w]:
            line(z, y - 6, z, y + 6, c, 2)
        out.append(
            f'<circle cx="{x:.2f}" cy="{y}" r="6" fill="white" stroke="{c}" stroke-width="4"/>'
        )
        text(913, y + 6, interval(v), 17, c, True)
    line(38, 502, 1142, 502)
    text(38, 544, "Cost of switching the outcome device", 22, INK, True)
    text(
        38,
        573,
        "Subtract the same-device row from each other-device row. Positive values reduce the advantage of long history.",
        16,
        SUB,
    )
    for i, (label2, row, c) in enumerate(
        [("Change   /   primary", change, VIOLET), ("Absolute level", level, ORANGE)]
    ):
        v = row["change"][label]["switched_minus_same"]
        y = 615 + 36 * i
        text(38, y, label2, 17, c, True)
        text(318, y, interval(v), 18, c, True)
        text(
            657, y, f"Positive in {v['positive']} of {table['people']} people", 17, SUB
        )
    line(38, 680, 1142, 680)
    cost = change["mae"]
    text(38, 718, "Same-device error", 17, INK, True)
    for i, (key, name) in enumerate(
        [
            ("hold", "Hold last"),
            ("g120p120", "Two hours"),
            ("g5p120", "Last reading GRU"),
        ]
    ):
        text(318 + 268 * i, 718, f"{name}   {cost[key][4]:.2f}", 17, INK, key == "hold")
    text(
        38,
        763,
        "The source interpolated both series. These are retrospective comparisons of labels, with participants resampled at fixed fits.",
        16,
        SUB,
    )
    text(
        38,
        796,
        "Das et al.   /   CGMacros 1.0.0   /   doi.org/10.13026/3z8q-x658   /   CC BY-NC-SA 4.0   /   Aggregate analysis",
        15,
        SUB,
    )
    return "\n".join([*out, "</g></svg>", ""])
