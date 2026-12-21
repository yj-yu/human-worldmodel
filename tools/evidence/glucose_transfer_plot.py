"""Original illustration from the aggregate sensitivity and action tests."""

from html import escape
from itertools import pairwise
from pathlib import Path

PLOT = Path(__file__).with_name("glucose_transfer.svg")
INK = "#132d42"
MUTE = "#466174"
LIGHT = "#d8e2eb"
TEAL = "#00776e"
PURPLE = "#7741ac"
ORANGE = "#b64512"
BLUE = "#2959a2"


def render(results):
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1136 802" width="1136" height="802" role="img" aria-labelledby="ftitle fdesc">',
        '<title id="ftitle">Glucose revisions and transfer between conditions</title>',
        '<desc id="fdesc">Top, sensitivity of predictions to a rise in the glucose reading at 30 minutes. The original appearance sensitivity turns negative after 70 minutes. Bottom, the crossed model understates most measured differences when one action is changed.</desc>',
        '<rect width="1136" height="802" fill="#fafcfd" rx="14"/><g font-family="DejaVu Sans, sans-serif">',
    ]

    def label(x, y, msg, size=15, color=INK, bold=400, anchor="start"):
        parts.append(
            f'<text x="{x}" y="{y}" fill="{color}" font-size="{size}" font-weight="{bold}" text-anchor="{anchor}">{escape(msg)}</text>'
        )

    def line(x, y, x2, y2, stroke=LIGHT, w=1, dash="none"):
        parts.append(
            f'<path d="M{x} {y}L{x2} {y2}" stroke="{stroke}" stroke-width="{w}" stroke-dasharray="{dash}"/>'
        )

    def circle(x, y, c, r):
        parts.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>')

    label(32, 42, "What does the model learn from a glucose reading?", 26, INK, 700)
    label(
        32,
        73,
        "Bath crossover   ·   12 participants, 36 visits   ·   All visits of the test participant held out",
        16,
        MUTE,
    )
    line(32, 94, 1104, 94)
    label(
        32,
        129,
        "A    Sensitivity to a small rise in the 30 min glucose reading",
        19,
        INK,
        650,
    )
    styles = [
        ("linear", "Linear reference", BLUE, "6 4"),
        ("diagonal", "Original pairs", ORANGE, "none"),
        ("product_both", "Crossed, update both", PURPLE, "none"),
        ("product_response", "Crossed, response only", TEAL, "3 3"),
    ]
    for x, (_, name, c, dash) in zip([33, 278, 502, 808], styles, strict=True):
        line(x, 160, x + 31, 160, c, 3, dash)
        label(x + 42, 165, name, 15, c, 600)
    conditions = ["cycling", "breakfast"]
    for j, (measure, title, units, ticks, limits) in enumerate(
        [
            (
                "glucose",
                "Plasma glucose",
                "mg/dL",
                [-0.25, 0, 0.25, 0.5, 0.75, 1],
                [-0.25, 1],
            ),
            ("rate", "Glucose appearance", "mg/min", [-0.5, 0, 1, 2, 3], [-0.5, 3]),
        ]
    ):
        x = 36 + 547 * j
        label(x, 202, f"{title}  ·  {units} per mg/dL", 16, INK, 600)
        low, high = limits

        def y(v, low=low, high=high):
            if v < low or v > high:
                raise ValueError("Response outside axis")
            return round(385 - (v - low) * 155 / (high - low), 2)

        for tick in ticks:
            yy = y(tick)
            line(x + 62, yy, x + 490, yy, LIGHT if tick else MUTE)
            label(x + 53, yy + 5, f"{tick:g}", 14, MUTE, anchor="end")
        time = results["sensitivity"]["minutes"]

        def horizontal(n, x=x):
            return x + 71 + 51 * n

        for i, t in enumerate(time):
            label(horizontal(i), 409, str(t), 14, MUTE, anchor="middle")
        for key, _, color, dash in styles:
            values = results["sensitivity"][measure][key]["mean"]
            points = [
                (horizontal(i), y(v * (1000 if j else 1))) for i, v in enumerate(values)
            ]
            for (a, b), (c, d) in pairwise(points):
                line(a, b, c, d, color, 2.6, dash)
            for a, b in points:
                circle(a, b, color, 3.5)
    label(
        568,
        438,
        "Future sample time in minutes    ·    Slopes evaluated at each training mean",
        15,
        MUTE,
        400,
        "middle",
    )
    line(32, 461, 1104, 461)
    label(
        32,
        496,
        "B    Predicting an action difference using a third visit",
        19,
        INK,
        650,
    )
    for x, c, legend in [
        (34, INK, "Observed mean"),
        (275, PURPLE, "Crossed, update both"),
        (576, TEAL, "Crossed, response only"),
    ]:
        circle(x + 6, 525, c, 6)
        label(x + 21, 530, legend, 15, c, 600)
    for j, (key, unit, high) in enumerate(
        [
            ("glucose", "Glucose difference  ·  mg/dL", 13),
            ("rate", "Appearance difference  ·  mg/min", 70),
        ]
    ):
        x = 36 + j * 547
        label(x, 570, unit, 16, INK, 600)
        for i, name in enumerate(conditions):
            row = results["transfer"][name][key]["contrast"]
            base = 595 + i * 86
            label(x, base + 24, ("Cycling", "Breakfast")[i], 15, INK, 600)
            for index, (color, method) in enumerate(
                [(INK, None), (PURPLE, "product_both"), (TEAL, "product_response")]
            ):
                v = (
                    row["predictedMean"][method] if method else row["observedMean"]
                ) * (1000 if j else 1)
                if v < 0 or v > high:
                    raise ValueError("Contrast outside axis")
                start = x + 100
                yy = base + index * 20
                end = start + int(342 * v / high)
                line(start, yy, end, yy, color, 10)
                label(end + 10, yy + 5, f"{v:.2f}", 14, color, 600)
    line(32, 750, 1104, 750)
    label(
        568,
        782,
        "Means across people and times. The reference supplies glucose changes at 30 and 60 min. Each target visit stays hidden.",
        14,
        MUTE,
        400,
        "middle",
    )
    return "\n".join(parts + ["</g></svg>\n"])
