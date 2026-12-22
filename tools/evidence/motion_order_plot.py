"""Figure from the aggregate timing experiment. No participant data."""

import argparse
import json
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPORT = HERE / "motion_order.json"
FIG = HERE / "motion_order.svg"

INK = "#142f42"
MUTED = "#435f71"
GRID = "#d8e3ea"
F = "#00796e"
S = "#b64a22"


def read():
    return json.loads(REPORT.read_text(encoding="utf-8"))


def render(data):
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="716" viewBox="0 0 1100 716" role="img" aria-labelledby="title desc">',
        '<title id="title">When does pulse change?</title>',
        '<desc id="desc">The recurrent model predicts pulse shape better with recorded activity timing than with reversed timing. A linear model predicts shape even better. The recurrent model with recorded timing has the lowest mean absolute error at both sites.</desc>',
        '<rect width="1100" height="716" fill="#f7fafc"/>',
        '<g font-family="DejaVu Sans, sans-serif">',
    ]

    def text(x, y, label, size=15, fill=MUTED, weight=400, anchor="start"):
        parts.append(
            f'<text x="{x:.2f}" y="{y:.2f}" fill="{fill}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}">{escape(str(label))}</text>'
        )

    def line(x1, y1, x2, y2, color=GRID, width=1, dash=""):
        parts.append(
            f'<line x1="{x1:.2f}" x2="{x2:.2f}" y1="{y1:.2f}" y2="{y2:.2f}" stroke="{color}" stroke-width="{width}"{dash}/>'
        )

    def dot(x, y, color, r=4, inside="#fff"):
        parts.append(
            f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r}" fill="{inside}" stroke="{color}" stroke-width="2"/>'
        )

    text(36, 46, "When does pulse change?", 30, INK, 700)
    text(
        36,
        78,
        "One-hour predictions • 12 five-minute bins • errors in beats per minute • smaller is better",
        17,
    )
    text(236, 128, "Curve shape", 20, INK, 700)
    text(662, 128, "Pulse values", 20, INK, 700)
    text(236, 151, "RMSE after removing each curve’s mean")
    text(662, 151, "Mean absolute error")
    labels = [
        ("clock", "Recurrent · timed"),
        ("reverse", "Reversed"),
        ("spread", "Evenly spread"),
        ("still", "Activity off"),
        ("linear", "Linear · timed"),
        ("last", "Last pulse"),
    ]
    for i, (site, label) in enumerate((("brno", "Brno"), ("hupa", "HUPA-UCM"))):
        result = data[site]["all"]
        base = 188 + 233 * i
        text(36, base, label, 17, INK, 700)
        text(36, base + 20, f"{result['people']} people", 14)
        for metric, left in (("centeredRMSE", 236), ("mae", 662)):

            def scale(x, left=left):
                return left + 14 * x

            for tick in range(0, 26, 5):
                x = scale(tick)
                text(x, base, tick, 14, MUTED, 400, "middle")
                line(x, base + 10, x, base + 200)
            best = min(row[metric] for row in result["errors"].values())
            for j, (key, name) in enumerate(labels):
                y = base + 35 + j * 30
                x = result["errors"][key][metric]
                color = {"clock": F, "linear": S}.get(key, MUTED)
                weight = 700 if key in ("clock", "linear") else 400
                if left == 236:
                    text(36, y + 5, name, 15, color, weight)
                line(left, y, scale(x), y, color, 4 if weight == 700 else 2)
                dot(
                    scale(x),
                    y,
                    color,
                    5 if best == x else 4,
                    color if best == x else "#fff",
                )
                text(scale(x) + 12, y + 5, f"{x:.2f}", 15, color, weight)
    line(36, 642, 1064, 642)
    text(
        36,
        671,
        "Same activity totals in the timed, reversed and evenly spread plans. Filled dot marks lowest error.",
        16,
        INK,
    )
    text(
        36,
        695,
        "BUT CGM (526 hours) and HUPA-UCM (1,273 hours, step proxy). Equal weight per person. Retrospective.",
        15,
    )
    return "\n".join(parts + ["</g></svg>", ""])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    content = render(read())
    if parser.parse_args().check:
        if content != FIG.read_text(encoding="utf8"):
            raise SystemExit("Motion-order plot is out of date.")
    else:
        FIG.write_text(content, encoding="utf8")
