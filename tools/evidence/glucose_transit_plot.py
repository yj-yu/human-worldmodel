"""Original vector figure from group summaries, no individual traces."""

from html import escape
from pathlib import Path

PLOT = Path(__file__).with_name("glucose_transit.svg")
INK = "#10293d"
SUB = "#42596a"
GRID = "#dbe5eb"
STYLE = {
    "observed": (INK, "Measurements"),
    "glucose": ("#bb5326", "Glucose only"),
    "first": ("#7657a5", "Rate first"),
    "joint": ("#00766b", "Joint"),
}


def render(data):
    items = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="819" viewBox="0 0 1200 819" role="img" aria-labelledby="title desc">',
        '<title id="title">Tradeoffs in fitting glucose appearance and concentration</title>',
        '<desc id="desc">The glucose-only fit peaks too early in the appearance panel. Joint training improves appearance error. At Stanford it lowers 30-minute error but increases 120-minute error.</desc>',
        '<rect width="1200" height="819" rx="15" fill="#fafcfd"/>',
        '<g font-family="DejaVu Sans, sans-serif" fill="#10293d">',
    ]

    def text(x, y, content, size=15, color=INK, bold=400, anchor="start"):
        items.append(
            f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{bold}" fill="{color}" text-anchor="{anchor}">{escape(content)}</text>'
        )

    def line(x, y, x1, y1, color=GRID, width=1):
        items.append(
            f'<path d="M{x} {y} L{x1} {y1}" fill="none" stroke="{color}" stroke-width="{width}"/>'
        )

    def dot(x, y, color):
        items.append(
            f'<circle cx="{x:.2f}" cy="{y:.2f}" fill="#fafcfd" stroke="{color}" stroke-width="2.6" r="4.2"/>'
        )

    text(38, 40, "A second measurement changes the fit", 28, INK, 700)
    text(
        38,
        69,
        "Bath  ·  12 men  ·  Three visits per person  ·  Means across visits and held-out predictions",
        16,
        SUB,
    )
    for (key, (color, title)), left in zip(
        STYLE.items(), (38, 271, 478, 648), strict=True
    ):
        line(left, 104, left + 34, 104, color, 2.8)
        if key == "observed":
            dot(left + 17, 104, color)
        text(left + 44, 109, title, 15, color, 600)
    for k, left, title, unit, high in (
        ("rate", 96, "A    Drink-derived appearance", "g/min", 0.8),
        ("glucose", 688, "B    Plasma glucose change", "mg/dL", 100),
    ):
        block = data["bath"][k]
        text(left - 53, 155, title, 19, INK, 700)
        text(left + 450, 155, unit, 15, SUB, 400, "end")
        top = 181
        bottom = 411

        def y(v, bottom=bottom, top=top, high=high):
            return bottom - (bottom - top) * v / high

        for step in range(5):
            val = high * step / 4
            yy = round(y(val), 1)
            text(
                left - 14,
                yy + 5,
                f"{val:.1f}" if high < 1 else str(int(val)),
                14,
                SUB,
                400,
                "end",
            )
            line(left, yy, left + 450, yy)
            text(
                left + 112.5 * step, bottom + 22, str(step * 30), 14, SUB, 400, "middle"
            )
        text(left + 225, bottom + 47, "Minutes from first sip", 14, SUB, 400, "middle")
        for key in ("glucose", "first", "joint", "observed"):
            color = STYLE[key][0]
            average = [
                sum(row) / len(row)
                for row in zip(*block["meanCurves"][key], strict=True)
            ]
            points = [(left + i * 37.5, y(v)) for i, v in enumerate([0, *average])]
            xy = " ".join(f"{a:.2f},{b:.2f}" for a, b in points)
            dash = {"observed": "", "joint": "", "first": "3 5", "glucose": "10 5"}[key]
            attr = f' stroke-dasharray="{dash}"' if dash else ""
            items.append(
                f'<polyline points="{xy}" fill="none" stroke="{color}" stroke-width="{2.1 if key == "observed" else 3.3}" stroke-linejoin="round" stroke-linecap="round"{attr}/>'
            )
            if key == "observed":
                for a, b in points:
                    dot(a, b, color)
        for i, key in enumerate(("glucose", "first", "joint")):
            v = block["scores"][key]["mae"]
            label = f"{v:.3f}" if high < 1 else f"{v:.2f}"
            text(
                left + i * 172 - 45,
                492,
                f"{STYLE[key][1]}   {label}",
                14,
                STYLE[key][0],
                600,
            )
    text(
        600,
        522,
        "Values below each panel are mean absolute errors across people. The curves show group means.",
        14,
        SUB,
        400,
        "middle",
    )
    line(38, 548, 1162, 548)
    text(38, 583, "C    Forecast error after overnight fasting", 20, INK, 700)
    text(
        38,
        611,
        "Stanford  ·  51 participants  ·  No prior breakfast or cycling  ·  Mean absolute error in mg/dL",
        15,
        SUB,
    )
    scores = data["stanford"]["paired"]["scores"]
    for j, (k, (_, label)) in enumerate(list(STYLE.items())[1:]):
        y0 = 654 + j * 39
        color = STYLE[k][0]
        text(38, y0 + 5, label, 15, color, 600)
        for col, t in enumerate(("30", "120")):
            x = 239 + col * 477
            value = scores[k]["minutes"][t]["mae"]
            if j == 0:
                text(x, 637, f"{t} min", 14, INK, 600)
            line(x, y0, x + 350, y0, GRID, 12)
            line(x, y0, x + 350 * value / 32, y0, color, 12)
            text(x + 367, y0 + 5, f"{value:.2f}", 15, color, 600)
    text(
        38,
        775,
        "Same 75 g dose. The Stanford comparison has two follow-up measurements and no tracer endpoint.",
        14,
        SUB,
    )
    text(
        38,
        797,
        "Data from Edinburgh et al. and Hall et al. (CC BY 4.0). Original analysis and graphics by Human Worldmodel.",
        13,
        SUB,
    )
    items.append("</g></svg>")
    return "\n".join(items) + "\n"
