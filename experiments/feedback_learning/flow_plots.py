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


def heading(a, x, y, key, title):
    from plots import blue, color, txt

    txt(a, x, y, key, 9.6, blue, bold=True)
    txt(a, x + 12, y, title, 9.2, color, bold=True)


def flow():
    import numpy as np
    from language_plots import bar, page
    from plots import blue, color, fine, gray, muted, put, red, txt

    ledger = read("flow")["ledger"]["grams_by_minute"]
    scores = read("flow_timing")["errors"]["late"]
    fig, a = page(113)
    heading(a, 1.4, 7, "A", "Plasma glucose")
    heading(a, 124, 7, "B", "Cumulative entry")
    heading(a, 266, 7, "C", "Mean absolute error")
    for panel, x0, x1, field, unit, ticks in [
        (0, 18, 108, "glucose", "Change (mg/dL)", (0, 30, 60, 90)),
        (1, 139, 230, "appeared", "From the drink (g)", (0, 25, 50, 75)),
    ]:
        txt(a, x0, 20, unit, 8.15, muted)

        def pos(value, top=ticks[-1]):
            return 91 - 60 * np.asarray(value) / top

        for value in ticks:
            y = pos(value)
            txt(a, x0 - 4, y, str(value), 8.1, muted, "right")
            bar(a, x0, x1, y, fine if value else muted)
        xx = np.linspace(x0, x1, 121)
        for t in (0, 60, 120):
            txt(a, xx[t], 104, ("0", "60", "120 min")[t // 60], 8.15, muted, "center")
        traces = []
        for key in ("low", "high"):
            traces.append(np.asarray(ledger[key][field]).mean(0))
        if panel == 0:
            np.testing.assert_allclose(*traces, rtol=0, atol=1e-8)
            a.plot(xx, pos(traces[0]), color=blue, lw=1.85)
            a.plot(xx, pos(traces[1]), color=red, ls=(0, (2.25, 2.25)), lw=1.85)
            txt(a, 60, 78, "Same curve", 8, color, ha="center")
        else:
            a.fill_between(
                xx, pos(traces[0]), pos(traces[1]), color="#E6EEF3", zorder=-0.5
            )
            for i, (data, ink) in enumerate(zip(traces, (blue, red), strict=True)):
                y = pos(data)
                a.plot(xx, y, color=ink, lw=1.6, ls=("-", (0, (3.4, 1.55)))[i])
                a.plot(
                    xx[-1],
                    y[-1],
                    marker=("o", "D")[i],
                    ms=4.3,
                    mfc=ink,
                    mec="white",
                    mew=0.5,
                )
                txt(a, x1 + 5, y[-1], f"{data[-1]:.1f}", 8.6, ink, bold=True)
    txt(a, 266, 22, "Model", 8.15, muted)
    txt(a, 361, 22, "Rate", 8.15, muted, ha="center")
    txt(a, 413, 22, "Glucose", 8.15, muted, ha="center")
    txt(a, 361, 33, "g/min", 8.05, muted, ha="center")
    txt(a, 413, 33, "mg/dL", 8.05, muted, ha="center")
    bar(a, 266, 437, 40, muted)
    bar(a, 266, 437, 91, fine)
    for i, (name, key) in enumerate(
        [
            ("Fixed curve", "fixed_joint"),
            ("Rates only", "native_rate"),
            ("Both outputs", "native_joint"),
            ("Linear model", "direct"),
        ]
    ):
        yy = (50, 66, 82, 101)[i]
        txt(a, 266, yy, name, 8.6, color)
        for signal, right, stem, cap, ink, n in (
            ("rate", 381, 337, 0.12, gray, 4),
            ("glucose", 435, 389, 35, gray, 2),
        ):
            number = scores[signal]["mae"][key]
            length = (15 if n == 4 else 19) * number / cap
            a.plot(
                [stem, stem + length], [yy, yy], lw=3.8, c=ink, solid_capstyle="butt"
            )
            txt(a, right, yy, f"{number:.{n}f}", 8.55, color, "right")
    put(fig, "hwm-flow")


def timing():
    import numpy as np
    from language_plots import bar, page
    from plots import blue, color, fine, muted, put, red, teal, txt

    estimate = read("flow_timing")
    summary = read("flow")["late"]
    fig, a = page(135)
    for item, (x0, x1, name, axis, ticks) in enumerate(
        [
            (19, 130, "Appearance", "Rate (g/min)", (0, 0.2, 0.4, 0.6, 0.8)),
            (167, 278, "Plasma glucose", "Change (mg/dL)", (0, 30, 60, 90)),
        ]
    ):
        heading(a, x0 - 18, 7, "AB"[item], name)
        txt(a, x0, 21, axis, 8.3, muted)

        def loc(val, top=ticks[-1]):
            return 96 - 63 * np.asarray(val) / top

        xx = np.linspace(x0, x1, 13)
        for value in ticks:
            y = loc(value)
            bar(a, x0, x1, y, muted if value == 0 else fine)
            txt(a, x0 - 4, y, f"{value:g}", 8.05, muted, "right")
        for j in (0, 3, 6, 9, 12):
            txt(
                a,
                xx[j],
                107,
                str(j * 10) if j < 12 else "120 min",
                8.1,
                muted,
                "center",
            )
        a.plot([xx[6], xx[6]], [29, 96], lw=0.56, ls=(0, (2, 1.75)), c=muted, zorder=-2)
        for name, ink, style in [
            ("original", blue, (0, (3, 1.75))),
            ("native_rate", red, "-"),
            ("native_joint", teal, (0, (5, 1, 1.5, 1))),
        ]:
            curve = [0, *estimate["forecast_means"][name][item]]
            a.plot(xx, loc(curve), color=ink, ls=style, lw=1.4)
        measured = loc(estimate["reference_means"][item])
        a.plot(
            xx[1:],
            measured,
            ls="none",
            marker="o",
            ms=4.1,
            mec="white",
            mew=0.45,
            mfc=color,
        )
    a.plot(7, 125, marker="o", ms=4, mfc=color, mec="white", mew=0.45)
    txt(a, 13, 125, "Reference", 8.35)
    for x, name, ink, style in [
        (64, "Glucose fit", blue, (0, (3, 1.75))),
        (142, "Rates only", red, "-"),
        (214, "Both outputs", teal, (0, (5, 1, 1.5, 1))),
    ]:
        a.plot([x, x + 14], [125, 125], color=ink, lw=1.35, ls=style)
        txt(a, x + 18, 125, name, 8.35)
    heading(a, 302, 7, "C", "Readout time (min)")
    txt(a, 320, 21, "Late rate MAE (g/min)", 8.3, muted)

    def loc_c(value):
        return 96 - 63 * (np.asarray(value) - 0.08) / 0.06

    for v in (0.08, 0.10, 0.12, 0.14):
        bar(a, 320, 430, loc_c(v), fine)
        txt(a, 316, loc_c(v), f"{v:.2f}", 8, muted, "right")
    x = np.linspace(320, 430, 6)
    for i, minute in enumerate(range(10, 61, 10)):
        txt(a, x[i], 107, str(minute), 8.1, muted, "center")
    y = loc_c(summary["mean_absolute"]["shared"])
    bar(a, 320, 430, y, muted, 0.95)
    txt(a, 429, y + 7, "No reading", 8.05, muted, "right")
    for j, k in enumerate([3, 0]):
        ink = (red, blue)[j]
        yy = loc_c([summary["stress"][str(t)][k] for t in range(10, 61, 10)])
        a.plot(
            x,
            yy,
            color=ink,
            lw=1.16,
            marker=("D", "o")[j],
            ms=4.5,
            ls=("--", "-")[j],
            mec=(ink, "white")[j],
            mfc=("white", ink)[j],
            mew=(0.8, 0.5)[j],
        )
    for x0, mark, label, ink, fill in [
        (296, "o", "Published", blue, blue),
        (354, "D", "+ SD 0.20 g/min", red, "white"),
    ]:
        a.plot(x0, 125, marker=mark, mfc=fill, mec=ink, mew=0.85, ms=4.0)
        txt(a, x0 + 6, 125, label, 8.35)
    put(fig, "hwm-timing")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, required=True, help="folder for transparent PDFs"
    )
    args = parser.parse_args()
    os.environ["PAPER_OUT"] = str(args.out.resolve())
    flow()
    timing()


if __name__ == "__main__":
    main()
