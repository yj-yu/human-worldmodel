"""Draw the effect on error at each future time from aggregate scores."""

from html import escape
from pathlib import Path

PLOT = Path(__file__).with_name("glucose_update.svg")
INK = "#112f43"
GREY = "#526979"
GRID = "#d6e3e9"
DOWN = "#04796c"
UP = "#b64722"


def render(result):
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1136" height="730" viewBox="0 0 1136 730" role="img" aria-labelledby="title desc">',
        '<title id="title">What changed after one or two glucose readings?</title>',
        '<desc id="desc">Each bar shows the change in mean absolute error. After the 30-minute observation, the early glucose error decreases while early appearance error increases. The second observation helps later glucose forecasts.</desc>',
        '<rect width="1136" height="730" rx="15" fill="#fafcfd"/>',
        '<g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, message, size=15, color=INK, bold=400, anchor="start"):
        parts.append(
            f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{bold}" fill="{color}" text-anchor="{anchor}">{escape(message)}</text>'
        )

    def line(a, b, c, d, color=GRID):
        parts.append(f'<path d="M{a} {b}L{c} {d}" stroke="{color}" fill="none"/>')

    text(34, 42, "A glucose reading changes two forecasts", 27, INK, 700)
    text(
        34,
        74,
        "Change in mean absolute error  ·  Bath crossover  ·  12 held-out participants, 36 visits",
        16,
        GREY,
    )
    text(848, 42, "↑ Higher error", 15, UP, 700)
    text(983, 42, "↓ Lower error", 15, DOWN, 700)
    line(34, 97, 1102, 97)
    for i, (block, prior, label) in enumerate(
        [
            (
                "after30",
                "joint_prior",
                "First reading at 30 min, compared with no update",
            ),
            (
                "after60",
                "first_only",
                "Second reading at 60 min, compared with the first update",
            ),
        ]
    ):
        y = 131 + i * 273
        text(34, y, label, 19, INK, 650)
        for j, (name, unit, axis) in enumerate(
            [
                ("glucose", "Plasma change  ·  mg/dL", 12),
                ("rate", "Appearance rate  ·  g/min", 0.020),
            ]
        ):
            stats = result[block][name]
            x = 40 + j * 545
            col = stats["jointMinus"][prior]["delta"]
            text(x, y + 35, unit, 16, INK, 600)
            value = f"{col:+.2f}" if j == 0 else f"{col:+.4f}"
            text(
                x + 500,
                y + 35,
                "Mean   " + value,
                16,
                UP if col > 0 else DOWN,
                600,
                "end",
            )
            left = x + 65
            base = y + 132
            for k in [-1, 0, 1]:
                yline = base - 68 * k
                tick = "0" if k == 0 else f"{k * axis:+g}"
                text(left - 11, yline + 5, tick, 14, GREY, 400, "end")
                line(left, yline, x + 503, yline, GRID if k else INK)
            scores = stats["scores"]
            fresh = scores["joint"]["byTime"]["mae"]
            old = scores[prior]["byTime"]["mae"]
            for minute, a, b in zip(stats["times"], fresh, old, strict=True):
                change = (a - b) / axis
                if abs(change) > 1:
                    raise ValueError("Axis does not fit scores")
                xx = left + 22 + (minute - 40) * 4.9
                h = abs(change) * 68
                yy = base - h if change > 0 else base
                color = UP if change > 0 else DOWN
                parts.append(
                    f'<rect x="{xx - 12}" y="{yy:.2f}" width="24" height="{h:.2f}" fill="{color}" rx="1.5"/>'
                )
                text(xx, base + 89, str(minute), 14, GREY, 400, "middle")
        if i == 0:
            line(34, y + 240, 1102, y + 240)
    text(
        567,
        668,
        "Minutes after the first sip of the 75 g drink",
        15,
        INK,
        600,
        "middle",
    )
    text(
        567,
        701,
        "Only future times are scored. Each row uses a different reference forecast and time window.",
        15,
        GREY,
        400,
        "middle",
    )
    return "\n".join(parts + ["</g></svg>\n"])
