"""Render the liquid-order figure from public aggregates and simulator output."""

import argparse
import json
from html import escape
from pathlib import Path

from human_worldmodel.learning import liquid as liq

HERE = Path(__file__).resolve().parent
REPORT = HERE / "liquid_order_results.json"
FIG = HERE / "liquid_order.svg"

INK = "#142f42"
MUTED = "#435f71"
GRID = "#d8e3ea"
F = "#00796e"
S = "#b64a22"


def read():
    return json.loads(REPORT.read_text(encoding="utf-8"))


def render(data):
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="702" viewBox="0 0 1100 702" role="img" aria-labelledby="title desc">',
        '<title id="title">Which stage is slower?</title>',
        '<desc id="desc">At 10 grams the model stomach curves separate despite identical glucose. At 75 grams even the glucose curves separate. Choosing the order from a personal 25 gram visit did not reliably reduce primary forecast error.</desc>',
        '<rect width="1100" height="702" fill="#f7fafc"/>',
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

    text(36, 44, "Does the glucose curve tell us which stage is slower?", 28, INK, 700)
    text(
        36,
        76,
        "Simulated two-minute liquid inputs  /  Upper limit of 4 kcal/min  /  Fitted scale from 12 complete 10 g visits",
        16,
    )
    dash = ' stroke-dasharray="7 5"'
    line(38, 110, 79, 110, F, 4)
    text(88, 115, "F   Faster stomach", 16, F, 700)
    line(285, 110, 326, 110, S, 3, dash)
    text(335, 115, "S   Slower stomach", 16, S, 700)
    dot(561, 110, INK)
    text(576, 115, "Measured mean change from baseline, first cohort", 16, INK)

    group = data["first"]
    rate = liq.Rates.scaled(group["fullFit"]["scale"])

    def panel(column, title, load, gastric, horizon, ymin, ymax, step):
        left = 74 + column * 353
        w = 287
        X = lambda t: left + w * t / horizon
        Y = lambda v: 375 - 180 * (v - ymin) / (ymax - ymin)
        text(left - 34, 157, title, 17, INK, 700)
        for m in range(ymin, ymax + 1, step):
            y = Y(m)
            line(left, y, left + w, y, GRID if m else "#91a8b6", 1)
            text(left - 9, y + 5, m, 13, MUTED, anchor="end")
        for t in range(0, horizon + 1, horizon // 3):
            x = X(t)
            text(x, 397, t, 13, MUTED, anchor="middle")
        h = liq.simulate(
            liq.feed(load), (rate, rate.swap()), liq.Profile(group["profile"]["mass"])
        )
        curves = h.stomach if gastric else h.glucose - h.profile.glucose_mg_dl
        for index, color in enumerate((F, S)):
            coords = " ".join(
                f"{X(t):.2f},{Y(v):.2f}"
                for t, v in enumerate(curves[index, : horizon + 1])
            )
            parts.append(
                f'<polyline fill="none" stroke="{color}" stroke-width="{3.6 if index == 0 else 2.6}" points="{coords}"{dash if index else ""}/>'
            )
        if not gastric:
            for t, v in zip(
                data["minutes"], group["glucose"][str(load)]["change"], strict=True
            ):
                dot(X(t), Y(v), INK)
        diff = max(abs(curves[0] - curves[1]))
        unit = "g" if gastric else "mg/dL"
        text(left - 34, 184, f"Largest F–S gap   {diff:.2f} {unit}", 15)

    panel(0, "A    10 g   /   Stomach mass", 10, True, 60, 0, 10, 2)
    panel(1, "B    10 g   /   Glucose change", 10, False, 180, -10, 30, 10)
    panel(2, "C    75 g   /   Glucose change", 75, False, 180, -20, 100, 20)
    text(550, 426, "Minutes since the start of the liquid input", 15, anchor="middle")
    line(36, 444, 1064, 444)
    text(
        36,
        479,
        "D    Does using one person’s 25 g curve improve their 75 g forecast?",
        20,
        INK,
        700,
    )
    text(
        36,
        508,
        "Change in mean absolute error, mg/dL     /     Selection minus the 50:50 forecast     /     Lower favors selection",
        15,
    )
    x = lambda value: 589 + 680 * value
    for tick in range(-4, 5):
        xx = x(tick / 10)
        line(xx, 529, xx, 614, GRID if tick else INK, 1.3)
        text(xx, 635, f"{tick / 10:.1f}" if tick else "0", 13, anchor="middle")
    for i, (key, label) in enumerate(
        [("first", "First cohort"), ("second", "Second cohort")]
    ):
        metric = data[key]["fixed"]["glucose"]
        y = 552 + 43 * i
        lo, hi = metric["conditional95"]
        value = metric["selectedMinusBlend"]
        text(36, y + 5, f"{label}   n = {metric['people']}", 16, INK, 700)
        line(x(lo), y, x(hi), y, F, 4)
        for end in lo, hi:
            line(x(end), y - 7, x(end), y + 7, F, 2)
        dot(x(value), y, INK, 5, INK)
        text(
            1063,
            y + 5,
            f"{value:+.2f}  [{lo:+.2f}, {hi:+.2f}]".replace("-", "−"),
            15,
            INK,
            700,
            "end",
        )
    text(
        36,
        674,
        "Conditional 95% intervals, 10,000 person resamples. Exploratory reanalysis of Meyer-Gerspach et al. (2016).",
        15,
    )
    return "\n".join(parts + ["</g></svg>", ""])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    content = render(read())
    if parser.parse_args().check:
        if content != FIG.read_text(encoding="utf8"):
            raise SystemExit("Liquid-order plot is out of date.")
    else:
        FIG.write_text(content, encoding="utf8")
