"""Visualize forecast errors and the coverage hidden by pooling meals."""

from __future__ import annotations

import argparse
import json
from html import escape
from pathlib import Path

IMAGE = Path(__file__).with_name("condition.svg")
INK, MUTE, FAINT = "#153249", "#496476", "#d3e1e7"
A, B = "#067265", "#994520"


def render():
    r = json.loads(IMAGE.with_name("condition_results.json").read_text())["sites"]
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="754" viewBox="0 0 1120 754" font-family="Arial, Helvetica, sans-serif" role="img" aria-labelledby="title desc">',
        '<title id="title">How much does a half hour of sensor data change a two-hour forecast?</title>',
        '<desc id="desc">The learned correction improved glucose error relative to its prior. Its advantage over rerunning the model was unclear. At Brno, one-hour pulse intervals covered 92.3 percent overall, but only 63.8 percent when activity was logged within the first hour.</desc>',
        '<rect width="1120" height="754" fill="#ffffff"/>',
    ]

    def txt(x, y, copy, size=16, color=INK, bold=400, anchor="start"):
        out.append(
            f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{bold}" text-anchor="{anchor}">{escape(str(copy))}</text>'
        )

    def line(x, y, x2, y2, c=FAINT, weight=1, dash="none"):
        out.append(
            f'<line x1="{x}" x2="{x2}" y1="{y}" y2="{y2}" stroke="{c}" stroke-width="{weight}" stroke-dasharray="{dash}"/>'
        )

    def dot(x, y, c):
        out.append(f'<circle cx="{x}" cy="{y}" r="5.3" fill="{c}" />')

    txt(40, 47, "What did the first half hour tell us?", 30, INK, 700)
    txt(
        40,
        80,
        "Paired forecasts made at a meal and revised 30 minutes later   /   Endpoints measured at 60 minutes",
        17,
        MUTE,
    )
    line(40, 102, 1080, 102)
    txt(40, 139, "Error of the glucose forecast", 21, INK, 650)
    txt(40, 168, "Conditioned minus comparator, MAE in mg/dL", 16, MUTE)
    txt(40, 193, "Below zero favors conditioning. Meal only announced.", 15, MUTE)
    txt(632, 139, "Did the pulse interval cover?", 21, INK, 650)
    txt(632, 168, "Brno   /   90% marginal band after the update", 16, MUTE)
    txt(632, 193, "Activity groups reflect the full first hour.", 15, MUTE)
    for x, name, c in [
        (46, "Brno", A),
        (140, "Duke", B),
        (639, "Meal only", A),
        (784, "Logged schedule", B),
    ]:
        dot(x, 222, c)
        txt(x + 12, 228, name, 15, c, 600)

    def gx(v):
        return 234 + (v + 2) * 99

    def hx(v):
        return 789 + (v - 0.5) * 508

    for tick in (-2, -1, 0, 1):
        line(
            gx(tick),
            248,
            gx(tick),
            553,
            INK if not tick else FAINT,
            1.25 if not tick else 1,
        )
        txt(gx(tick), 575, str(tick), 15, MUTE, 400, "middle")
    for tick in (0.5, 0.6, 0.7, 0.8, 0.9, 1):
        line(
            hx(tick),
            248,
            hx(tick),
            553,
            INK if tick == 0.9 else FAINT,
            1.1,
            "4 4" if tick == 0.9 else "none",
        )
        txt(hx(tick), 575, str(round(100 * tick)) + "%", 14, MUTE, 400, "middle")
    for i, (key, name) in enumerate(
        [
            ("prior", "Prior"),
            ("last", "30 min pair only"),
            ("same_sensor", "Glucose only"),
            ("rerun", "Rerun GRU"),
        ]
    ):
        y = 282 + 74 * i
        txt(40, y + 5, name, 16, INK, 600)
        for site, offset, c in [("brno", -12, A), ("duke", 12, B)]:
            stats = r[site]["index"]["groups"]["all"]["conditioned_minus"][key]
            lo, mu, hi = [stats[k][0][0] for k in ("lower", "mean", "upper")]
            line(gx(lo), y + offset, gx(hi), y + offset, c, 2.3)
            dot(gx(mu), y + offset, c)
            txt(593, y + offset + 5, f"{mu:+.3f}", 15, c, 600, "end")
    for i, (key, name) in enumerate(
        [
            ("all", "All meals"),
            ("activity", "Activity logged"),
            ("no_activity", "No activity log"),
        ]
    ):
        y = 296 + 101 * i
        txt(632, y - 3, name, 16, INK, 600)
        q = r["brno"]["index"]["groups"][key]
        txt(632, y + 20, f"{q['bins']:,} bins", 14, MUTE)
        for policy, offset, c in [("index", -16, A), ("recorded", 16, B)]:
            value = r["brno"][policy]["groups"][key]["intervals"]["both"]["coverage"][
                0
            ][1]
            x = hx(value)
            line(hx(0.5), y + offset, x, y + offset, c, 2.4)
            dot(x, y + offset, c)
            txt(x - 7, y + offset - 7, f"{100 * value:.1f}%", 15, c, 600, "end")
    out.append('<rect x="40" y="604" width="1040" height="87" rx="11" fill="#edf6f5"/>')
    txt(
        61,
        637,
        "With activity logged, supplying the schedule helped. The nominal 90% band still missed often.",
        18,
        A,
        650,
    )
    txt(
        61,
        667,
        "The actual schedule is visible in retrospect. It would be unknown at issue without an advance plan.",
        16,
        INK,
    )
    txt(
        40,
        728,
        "BUT CGM, 56 people   /   BIG IDEAs Lab, 14   /   Equal participant weights   /   95% resampling intervals, fixed fits",
        15,
        MUTE,
    )
    return "\n".join([*out, "</svg>", ""])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    if p.parse_args().check:
        if IMAGE.read_text() != render():
            raise ValueError("Condition figure changed")
    else:
        IMAGE.write_text(render())
