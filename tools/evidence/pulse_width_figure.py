"""Render participant-weighted held-out interval summaries."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

FILE = Path(__file__).with_name("pulse_width.svg")
INK, SOFT, LINE = "#142f3f", "#486473", "#d8e5e8"
TEAL, ORANGE, BLUE, MUTED = "#006d64", "#b14a16", "#34539a", "#587383"


def render():
    d = json.loads(FILE.with_name("pulse_width_results.json").read_text())["sites"]
    title = "When does activity enter the record?"
    desc = "In Brno the pulse-scaled interval covered 92% when activity was recorded in both halves, but only 49% when activity appeared only after the cutoff. Activity timing was used for scoring only."
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1140" height="772" viewBox="0 0 1140 772" role="img" aria-labelledby="title desc" font-family="Arial, Helvetica, sans-serif">',
        f'<title id="title">{title}</title><desc id="desc">{desc}</desc>',
        '<rect width="1140" height="772" fill="#fbfdfd" rx="16"/>',
    ]

    def text(x, y, s, size=16, c=INK, weight=400, align="start"):
        svg.append(
            f'<text x="{x}" y="{y}" font-size="{size}" fill="{c}" font-weight="{weight}" text-anchor="{align}">{escape(str(s))}</text>'
        )

    def line(x, y, end, bottom, c=LINE, stroke=1, dash="none"):
        svg.append(
            f'<line x1="{x}" y1="{y}" x2="{end}" y2="{bottom}" stroke="{c}" stroke-width="{stroke}" stroke-dasharray="{dash}" />'
        )

    def dot(x, y, c, r=6):
        svg.append(
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" stroke="#fbfdfd" stroke-width="1.4"/>'
        )

    def metric(row, key):
        return row[key][0][1]

    text(36, 40, "HELD-OUT PEOPLE   /   POST-MEAL FORECASTS", 15, TEAL, 700)
    text(36, 83, title, 33, INK, 700)
    text(
        36,
        116,
        "Brno  ·  56 people  ·  3,074 meal bins  ·  Pulse at +60 min from sensors through +30 min",
        18,
        SOFT,
    )
    line(36, 137, 1104, 137)
    text(
        36, 171, "A    Does the 90% interval include the recorded pulse?", 21, INK, 700
    )
    text(
        36,
        197,
        "Activity logs define groups after prediction. Only the final column supplies a matching advance diary.",
        16,
        SOFT,
    )
    text(36, 237, "Activity in first hour", 15, SOFT, 600)
    text(278, 237, "Bins", 15, SOFT, 600, "end")
    text(389, 237, "Original", 15, MUTED, 600, "middle")
    text(553, 237, "Pulse-scaled", 15, TEAL, 600, "middle")
    text(685, 237, "Pulse-scaled width", 15, SOFT, 600)
    text(1018, 237, "With diary¹", 15, BLUE, 600, "middle")
    line(36, 249, 1104, 249)
    for i, (key, label) in enumerate(
        (
            ("neither", "No activity logged"),
            ("past_only", "First 30 min only"),
            ("both", "Both halves"),
            ("later_only", "Last 30 min only"),
            ("all", "All bins"),
        )
    ):
        y = 277 + 40 * i
        g = d["brno"]["index"]["groups"][key]
        a = g["methods"]
        b = d["brno"]["recorded"]["groups"][key]["methods"]["pulse"]
        if key == "later_only":
            svg.append(
                f'<rect x="30" y="{y - 24}" width="1080" height="37" fill="#fff2e9" rx="6"/>'
            )
        text(
            36,
            y,
            label,
            17,
            ORANGE if key == "later_only" else INK,
            600 if i >= 3 else 400,
        )
        text(278, y, f"{g['bins']:,}", 17, SOFT, 400, "end")
        for x, r, color in (
            (389, a["original"], MUTED),
            (553, a["pulse"], TEAL),
            (1018, b, BLUE),
        ):
            v = metric(r, "coverage")
            text(x, y, f"{v:.1%}", 18, color, 600, "middle")
        z = metric(a["pulse"], "width")
        line(686, y - 6, 806, y - 6, LINE, 8)
        line(
            686, y - 6, 686 + 1.5 * z, y - 6, ORANGE if key == "later_only" else TEAL, 8
        )
        text(819, y, f"{z:.1f} bpm", 16)
        line(36, y + 14, 1104, y + 14)
    text(
        36,
        476,
        "¹ Same scale method, complete diary through target, including food and activity. Widths shown for the hidden diary.",
        15,
        SOFT,
    )
    text(36, 519, "B    Interval score change with pulse scaling", 21, INK, 700)
    text(
        36,
        545,
        "Difference from a refitted constant scale, bpm. Negative favors pulse scaling. 95% participant bootstrap intervals.",
        16,
        SOFT,
    )

    def x(v):
        return 753 + v * 74

    for v in [-6, -5, -4, -3, -2, -1, 0, 1]:
        line(x(v), 571, x(v), 674, INK if v == 0 else LINE, 1.5 if v == 0 else 1)
        text(x(v), 697, str(v).replace("-", "−"), 14, SOFT, 400, "middle")
    for j, (s, label, color) in enumerate(
        (("brno", "Brno  ·  56 people", TEAL), ("duke", "Duke  ·  14 people", BLUE))
    ):
        g = d[s]["index"]["groups"]["all"]["paired"]["pulse_minus_constant"]["score"]
        a, b, c = (metric(g, k) for k in ("lower", "mean", "upper"))
        y = 597 + 49 * j
        text(36, y + 6, label, 17, INK, 600)
        line(x(a), y, x(c), y, color, 3)
        dot(x(b), y, color, 7)
        text(
            1098,
            y + 6,
            f"{b:+.2f}  [{a:+.2f}, {c:+.2f}]".replace("-", "−"),
            17,
            color,
            600,
            "end",
        )
    line(36, 718, 1104, 718)
    text(
        36,
        747,
        "Means give equal weight to each person. Sensor intervals are pointwise. Data from BUT CGM and BIG IDEAs Lab.",
        15,
        SOFT,
    )
    return "\n".join([*svg, "</svg>", ""])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        if FILE.read_text() != render():
            raise ValueError("Pulse interval figure changed")
    else:
        FILE.write_text(render())
