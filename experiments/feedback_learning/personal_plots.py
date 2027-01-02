# SPDX-License-Identifier: MIT
"""Render print panels from the published summaries alone."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "scenario_selection"))


def read(name):
    return json.loads((ROOT / "report" / (name + ".json")).read_text())


def legend(a, x, y):
    from plots import blue, red, txt

    marker(a, x, y, 0)
    marker(a, x + 26, y, 1)
    txt(a, x + 6, y, "C", 8.3, blue)
    txt(a, x + 32, y, "eICU", 8.3, red)


def marker(a, x, y, j, ms=4.7):
    from plots import blue, red

    ink = (blue, red)[j]
    a.plot(
        x,
        y,
        marker=("o", "D")[j],
        ms=ms,
        ls="none",
        mfc=(ink, "white")[j],
        mec=("white", ink)[j],
        mew=(0.55, 1.05)[j],
        zorder=5,
    )


def heading(a, x, y, key, title):
    from plots import blue, color, txt

    txt(a, x, y, key, 9.6, blue, bold=True)
    txt(a, x + 12, y, title, 9.2, color, bold=True)


def history():
    """Matched controls and event forecasts have their own fixed samples."""
    from language_plots import bar, page
    from plots import blue, fine, muted, put, red, txt

    sample = read("personal")["cohorts"]
    screens = read("budget")["cohorts"]
    fig, a = page(113)
    heading(a, 2, 7, "A", "Hours observed")
    heading(a, 124, 7, "B", "Matched updates")
    heading(a, 248, 7, "C", "Change in Brier score")
    legend(a, 378, 7)

    def scale(x):
        return 94 - (x - 0.5) * 140

    for v in (0.5, 0.6, 0.7, 0.8, 0.9):
        y = scale(v)
        txt(a, 17, y, f"{v:.1f}", 8, muted, "right")
        bar(a, 23, 110, y, fine)
        bar(a, 124, 232, y, fine)
    txt(a, 2, 21, "Scaled absolute error", 8.1, muted)
    txt(a, 124, 21, "Similar initial forecasts", 8.1, muted)
    xa = [27, 53, 79, 105]
    xb = [137, 179, 220]
    for x, k in zip(xa, ("6 h", "12 h", "18 h", "24 h"), strict=True):
        txt(a, x, 105, k, 8.25, muted, "center")
    for x, k in zip(xb, ("Initial", "Own", "Swapped"), strict=True):
        txt(a, x, 105, k, 8.25, muted, "center")
    x0 = 374

    def dx(x):
        return x0 + 765 * x

    for t, label in (
        (-0.06, "−.06"),
        (-0.03, "−.03"),
        (0, "0"),
        (0.03, "+.03"),
        (0.06, "+.06"),
    ):
        x = dx(t)
        txt(a, x, 105, label, 7.95, muted, "center")
        a.plot(
            [x, x],
            [29, 95],
            color=muted if t == 0 else fine,
            lw=0.8 if t == 0 else 0.48,
            zorder=-3,
        )
    txt(a, 248, 21, "24 h display", 8.1, muted)
    txt(a, x0, 21, "6 h frequencies", 8.1, muted, "center")
    for y, k in zip(
        [36, 53, 70, 87],
        ("E5 medoid", "Three random", "Three coupled", "All 128"),
        strict=True,
    ):
        txt(a, 248, y, k, 8.35)
    for j, site in enumerate(("c", "eicu")):
        ink = (blue, red)[j]
        z = sample[site]
        ya = [scale(z["scores"][f"learned_{h}"]["loss"]) for h in (6, 12, 18, 24)]
        yb = [scale(x) for x in z["control"]["loss"]]
        a.plot(xa, ya, ls=("-", "--")[j], c=ink, lw=1.3)
        for x, y in zip(xa, ya, strict=True):
            marker(a, x, y, j, 5.15)
        for x, y in zip(xb, yb, strict=True):
            marker(a, x, y, j, 5.15)
        data = screens[site]["raw"]
        con = data["selection"]["contrasts"]
        scores = data["budget"]["curves"]

        def any_case(key, con=con):
            stats = con[key + "-early_uniform"]
            return stats["difference"][1], [r[1] for r in stats["ci95"]]

        def triple(key, scores=scores):
            stats = scores[key]
            return stats["difference"][2], [r[2] for r in stats["ci95"]]

        rows = (
            any_case("late_balanced"),
            triple("independent"),
            triple("coupled"),
            any_case("late_uniform"),
        )
        for i, (value, (lo, hi)) in enumerate(rows):
            y = 36 + i * 17 + (j - 0.5) * 6
            if dx(lo) < 317 or dx(hi) > 437:
                raise ValueError("Check horizontal scale")
            a.plot([dx(lo), dx(hi)], [y, y], lw=1.15, c=ink, zorder=2)
            marker(a, dx(value), y, j, 4.75)
    put(fig, "hwm-history")


def reliability():
    """Learn from a larger source and measure sensitivity to later input quality."""
    from language_plots import bar, page
    from plots import blue, fine, muted, put, red, txt

    cohorts = read("personal")["cohorts"]
    fig, a = page(119)
    heading(a, 2, 7, "A", "Training stays")
    heading(a, 163, 7, "B", "Later readings")
    heading(a, 309, 7, "C", "Coverage")
    legend(a, 381, 7)
    for x, k in (
        (2, "Scaled error"),
        (163, "Scaled error at hour 24"),
        (309, "Mean across tests (%)"),
    ):
        txt(a, x, 21, k, 8, muted)

    def sy(v):
        return 96 - 150 * (v - 0.55)

    for value in (0.6, 0.7, 0.8, 0.9):
        y = sy(value)
        txt(a, 16, y, f"{value:.1f}", 8.2, muted, "right")
        bar(a, 23, 150, y)
        bar(a, 163, 295, y)
    ticks = (28, 55, 82, 110, 140)
    for x, label in zip(ticks, ("250", "500", "1,000", "2,000", "3,994"), strict=True):
        txt(a, x, 110, label, 8.15, muted, "center")
    for x, label in zip((180, 227, 274), ("Intact", "Noisy", "Half lost"), strict=True):
        txt(a, x, 110, label, 8.15, muted, "center")
    for x, label in zip((340, 383, 423), ("Intact", "Noisy", "Half lost"), strict=True):
        txt(a, x, 110, label, 8.15, muted, "center")

    def cy(v):
        return 97 - (v - 0.84) * 950

    for value in (0.84, 0.86, 0.88, 0.90):
        y = cy(value)
        txt(a, 321, y, str(round(value * 100)), 8.1, muted, "right")
        bar(
            a,
            326,
            438,
            y,
            muted if value == 0.9 else fine,
            0.8 if value == 0.9 else 0.5,
        )
    for j, group in enumerate(("c", "eicu")):
        data = cohorts[group]
        l = data["learning"]
        ink = (blue, red)[j]
        x = ticks
        actual = data["scores"]["learned_24"]["loss"]
        y = [sy(v) for v in [*l["mean"], actual]]
        a.plot(x, y, ls=("-", "--")[j], c=ink, lw=1.25)
        for u, v, sd in zip(x, y, l["sd"] + [0], strict=True):
            a.plot([u, u], [v - 150 * sd, v + 150 * sd], lw=0.95, color=ink, zorder=1)
            if sd:
                for sign in (-1, 1):
                    bar(a, u - 2, u + 2, v + sign * 150 * sd, ink, 0.65)
            marker(a, u, v, j, 4.3)
        stress = data["perturbation"]

        def avg(key, stress=stress):
            return [
                sum(stress[k][key]) / len(stress[k][key]) for k in ("noise", "drop")
            ]

        values = [actual, *avg("loss")]
        cover = [data["intervals"]["24"]["adaptive"]["mean_coverage"], *avg("coverage")]
        for u, v in zip((180, 227, 274), values, strict=True):
            marker(a, u, sy(v), j, 5.35)
        for u, v in zip((340, 383, 423), cover, strict=True):
            marker(a, u, cy(v), j, 5.35)
    put(fig, "hwm-reliability")


def survey():
    """Use the labels on the source form. Show negative as well as positive shifts."""
    from language_plots import bar, page
    from plots import blue, color, fine, muted, put, teal, txt

    data = read("survey")
    fig, a = page(151)
    heading(a, 2, 7, "A", "Survey category")
    heading(a, 147, 7, "B", "Change in absolute error")
    heading(a, 302, 7, "C", "Mean signed error")
    txt(a, 2, 21, "2015 to 2016", 8, muted)
    txt(a, 131, 21, "n", 8.2, muted, "right")
    for x, x1 in ((2, 134), (147, 285), (302, 438)):
        bar(a, x, x1, 30, muted)
        bar(a, x, x1, 131, fine)
    for j, (base, width, bounds, steps) in enumerate(
        (
            (149, 130, (-11, 5), (-10, -5, 0, 5)),
            (303, 132, (-22, 18), (-20, -10, 0, 10)),
        )
    ):

        def loc(u, base=base, width=width, bounds=bounds):
            return base + width * (u - bounds[0]) / (bounds[1] - bounds[0])

        ink = (teal, blue)[j]
        for t in steps:
            xx = loc(t)
            a.plot(
                (xx, xx),
                (30, 149),
                lw=0.75 if t == 0 else 0.46,
                c=muted if t == 0 else fine,
                zorder=-3,
            )
            txt(a, xx, 21, str(t).replace("-", "−"), 7.9, muted, "center")
        for i, (tag, label) in enumerate(
            [*data["ridreth3"].items(), ("all", "All eligible")]
        ):
            row = data["domains"][("ridreth3_" + tag) if tag != "all" else tag]
            y = 39 + 16.6 * i + (2 if i == 6 else 0)
            if j == 0:
                label = label.replace(
                    "Other race including multiracial", "Other or multiracial"
                )
                txt(a, 2, y, label, 8.35, color, bold=i == 6)
                txt(a, 131, y, f"{row['n']:,}", 8.25, color, "right", bold=i == 6)
                value = row["paired_mae"][2]
                lo, hi = [r[2] for r in row["paired_mae_ci95"]]
            else:
                value = row["metrics"][2][1]
                lo, hi = [r[2][1] for r in row["metric_ci95"]]
            if not bounds[0] < lo <= value <= hi < bounds[1]:
                raise ValueError("Unexpected survey domain range")
            a.plot([loc(lo), loc(hi)], [y, y], color=ink, lw=1.05)
            a.plot(
                loc(value),
                y,
                marker="s" if i == 6 else "o",
                mec="white",
                mew=0.6,
                ms=5.7 if i == 6 else 5.0,
                mfc=ink,
            )
    put(fig, "hwm-survey")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, required=True, help="folder for transparent PDFs"
    )
    args = parser.parse_args()
    os.environ["PAPER_OUT"] = str(args.out.resolve())
    history()
    reliability()
    survey()


if __name__ == "__main__":
    main()
