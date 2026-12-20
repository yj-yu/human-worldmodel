"""Render the speed curves and the paired tasks from frozen group data."""

import argparse
import json
from html import escape
from pathlib import Path

import numpy as np

if __package__:
    from . import run_model as m
else:
    import run_model as m

HERE = Path(__file__).resolve().parent
INK = "#122d41"
SUB = "#496378"
RULE = "#d5dfe6"
COLORS = ("#3572ac", "#079384", "#c6632a")
W = 1104


def draw():
    fitted = json.loads(m.FIT.read_text())
    dev = json.loads(m.DEV.read_text())
    extra = json.loads(m.EVAL.read_text())["extension"]
    pieces = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="682" viewBox="0 0 {W} 682" font-family="Arial, Helvetica, sans-serif" role="img" aria-labelledby="title desc">',
        '<title id="title">How speed and early observations change a predicted running stride</title>',
        '<desc id="desc">At higher speeds the model increases peak knee and hip flexion. Early observations reduced remaining-curve error on both development and extension trials. The extension is small and mainly covers the middle speed.</desc>',
        f'<rect width="{W}" height="682" fill="white"/>',
    ]

    def label(x, y, s, c=INK, size=16, w=400, align="start"):
        pieces.append(
            f'<text x="{x:g}" y="{y:g}" font-size="{size}" font-weight="{w}" fill="{c}" text-anchor="{align}">{escape(s)}</text>'
        )

    def line(x, y, b, h, c=RULE, width=1):
        pieces.append(
            f'<path d="M{x:g} {y:g}L{b:g} {h:g}" stroke="{c}" stroke-width="{width}"/>'
        )

    label(36, 43, "Speed and joint motion over a running stride", size=27, w=700)
    label(
        36,
        72,
        "Group predictions before retargeting. Each trace starts at foot strike.",
        SUB,
    )
    for j, v in enumerate(m.SPEEDS):
        x = 702 + 119 * j
        line(x, 39, x + 24, 39, COLORS[j], 4)
        label(x + 31, 45, f"{v:.1f} m/s", COLORS[j], 16, 700)
    for i, (name, low, high) in enumerate(
        [
            ("Hip flexion", -20, 60),
            ("Knee flexion", 0, 120),
            ("Ankle dorsiflexion", -30, 30),
        ]
    ):
        left = 72 + 352 * i
        label(left, 122, name + " (°)", size=18, w=700)

        def py(v, lo=low, hi=high):
            return 294 - 150 * (v - lo) / (hi - lo)

        for t in np.linspace(low, high, 5):
            line(left, py(t), left + 280, py(t), RULE if t else "#96acb9")
            label(left - 9, py(t) + 5, str(int(t)), SUB, 14, align="end")
        for t in [0, 25, 50, 75, 100]:
            label(left + 2.8 * t, 315, str(t) + "%", SUB, 13, align="middle")
        for j, v in enumerate(m.SPEEDS):
            y = m.predict(np.array(fitted["speed"]), v)[i] @ m.BASIS
            d = " ".join(
                f"{left + 2.8 * n:.1f},{py(y[n % 100]):.2f}" for n in range(101)
            )
            pieces.append(
                f'<polyline points="{d}" stroke="{COLORS[j]}" stroke-width="2.7" stroke-linejoin="round" fill="none"/>'
            )
    line(36, 348, 1068, 348)
    label(36, 384, "Prediction error for a new runner", size=23, w=700)
    label(
        36,
        410,
        "Mean absolute error in degrees. Each person has equal weight. Lower is better.",
        SUB,
    )
    for x, title, color in [
        (376, "Full cycle", COLORS[0]),
        (741, "After observing 0–25%", COLORS[1]),
    ]:
        label(x, 450, title, color, 18, 700)
    label(376, 473, "Phase only  →  Speed", SUB, 15)
    label(741, 473, "Speed  →  Speed + early angles", SUB, 15)
    for i, (name, group) in enumerate(
        [
            ("New person and speed  ·  27", dev["new_person_and_speed"]),
            ("New person  ·  27", dev["new_person"]),
            ("Extension  ·  11", extra),
        ]
    ):
        y = 504 + i * 48
        label(36, y, name, w=600)
        scores = group["pooled"]["mae"]
        for x, a, b, color in [
            (376, "degrees.phase.all", "degrees.speed.all", COLORS[0]),
            (741, "tail.speed.all", "tail.conditional.all", COLORS[1]),
        ]:
            u, v = scores[a], scores[b]
            line(x, y - 10, x + 24 * u, y - 10, "#a9bac6", 7)
            line(x, y + 1, x + 24 * v, y + 1, color, 7)
            label(x + 187, y + 1, f"{u:.2f}  →  {v:.2f}", INK, 16, 600)
    line(36, 625, 1068, 625)
    label(
        36,
        650,
        "Fukuchi, Fukuchi & Duarte · Figshare v5 · CC BY 4.0. The 11 additional runners are from the same archive.",
        SUB,
        14,
    )
    label(
        36,
        669,
        "17 extension trials, only three people at both endpoint speeds. Normalized mean cycles do not test live forecasting.",
        SUB,
        14,
    )
    return "\n".join([*pieces, "</svg>", ""])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    target = HERE / "running.svg"
    if p.parse_args().check:
        if draw() != target.read_text(encoding="utf8"):
            raise ValueError("Running figure needs regeneration")
    else:
        target.write_text(draw(), encoding="utf8")
