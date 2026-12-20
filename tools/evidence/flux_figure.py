"""Generate the two measured observables from group summaries only."""

from __future__ import annotations

from pathlib import Path

PLOT = Path(__file__).with_name("bath_appearance.svg")


def render(data):
    lines = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="724" viewBox="0 0 1180 724" role="img" aria-labelledby="title desc">',
        '<title id="title">Appearance of the test glucose peaks earlier than in the model</title>',
        '<desc id="desc">Twelve participants in a crossover. Group mean appearance peaks at 60 minutes, model at 100 minutes. The model also underestimates the early increases in plasma glucose.</desc>',
        '<rect width="1180" height="724" fill="#f7fafc"/>',
        '<g font-family="DejaVu Sans, sans-serif" fill="#152d45" font-size="15">',
        '<text x="38" y="46" font-size="27" font-weight="bold">When does the glucose in a drink reach the blood?</text>',
        '<text x="38" y="79" fill="#385167">75 g oral test  ·  12 men  ·  3 visits each</text>',
        '<path d="M620 72h34" stroke="#00736c" stroke-width="4"/><circle cx="637" cy="72" r="5" fill="#00736c"/>',
        '<text x="665" y="78">Group mean</text>',
        '<path d="M805 72h37" stroke="#c44027" stroke-dasharray="7 4" stroke-width="4"/>',
        '<text x="854" y="78">Fixed model</text>',
        '<rect x="993" y="62" width="21" height="17" fill="#c8e7e4"/>',
        '<text x="1025" y="78">Middle 50%</text>',
    ]
    for row, (metric, label, top, step) in enumerate(
        [
            ("rate", "Appearance of test glucose in plasma (g/min)", 1, 0.25),
            ("glucose", "Plasma glucose change from pre-drink sample (mg/dL)", 140, 35),
        ]
    ):
        y = 162 + row * 262
        lines.append(
            f'<text x="38" y="{y - 44}" font-weight="bold" font-size="18">{label}</text>'
        )
        for c, (key, name) in enumerate(
            [
                ("BR", "Breakfast + rest"),
                ("FE", "Fasting + cycling"),
                ("BE", "Breakfast + cycling"),
            ]
        ):
            arm = data["arms"][key]
            x = 90 + c * 370
            curves = arm[metric]
            low, high = curves["quartiles"]
            mean = curves["mean"]
            prediction = arm["predicted"] if row else data["model"]["rate"]

            def pt(j, v, x=x, y=y, top=top):
                if not (-0.16 * top <= v <= top):
                    raise ValueError("Axis limits")
                return f"{x + j * 25:.1f},{y + 151 * (1 - v / top):.1f}"

            def points(vals):
                return " ".join(pt(j, v) for j, v in enumerate(vals))

            lines.append(f'<text x="{x}" y="{y - 13}" fill="#284862">{name}</text>')
            for k in range(5):
                h = y + 151 * (1 - k / 4)
                lines.append(f'<path d="M{x} {h}h300" stroke="#c4d3df"/>')
                lines.append(
                    f'<text x="{x - 10}" y="{h + 5}" font-size="13" text-anchor="end" fill="#526477">{k * step:g}</text>'
                )
            for n in (0, 30, 60, 90, 120):
                lines.append(
                    f'<text x="{x + 2.5 * n}" y="{y + 179}" font-size="13" text-anchor="middle" fill="#526477">{n}</text>'
                )
            area = (
                points(low)
                + " "
                + " ".join(pt(i, high[i]) for i in reversed(range(len(high))))
            )
            lines.append(
                f'<polygon points="{area}" fill="#9bd9d3" fill-opacity="0.55"/>'
            )
            lines.append(
                f'<polyline points="{points(mean)}" fill="none" stroke="#00736c" stroke-width="3" stroke-linejoin="round"/>'
            )
            lines.append(
                f'<polyline points="{points(prediction)}" fill="none" stroke="#c44027" stroke-width="3" stroke-dasharray="8 5" stroke-linejoin="round"/>'
            )
            for j, v in enumerate(mean):
                cx, cy = pt(j, v).split(",")
                lines.append(f'<circle cx="{cx}" cy="{cy}" r="3.4" fill="#00736c"/>')
    lines.extend(
        [
            '<text x="590" y="642" text-anchor="middle">Minutes from drink</text>',
            '<text x="38" y="679" font-size="14" fill="#385167">Appearance is a dual-tracer estimate. Shading shows the middle half of the participant values at each visit time.</text>',
            '<text x="38" y="702" font-size="14" fill="#385167">Edinburgh et al. · University of Bath (2019) · CC BY 4.0 · 10.15125/BATH-00608 · New summaries and model overlay</text>',
            "</g></svg>",
        ]
    )
    return "\n".join(lines) + "\n"
