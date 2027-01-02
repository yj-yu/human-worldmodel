# SPDX-License-Identifier: MIT
"""Publish the matched glucose, mass and held-rate comparison without records."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

import numpy as np

from flow_plots import heading, read


def response():
    from language_plots import bar, page
    from plots import blue, color, fine, muted, put, red, teal, txt

    envelope = read("flow_memory")["joint_envelope"]
    reports = read("flow_schedule")["training"]
    fig, a = page(134)
    heading(a, 1, 7, "A", "Plasma glucose")
    heading(a, 126, 7, "B", "Glucose entry")
    heading(a, 263, 7, "C", "Rate error (g/min)")
    for panel, x0, x1, field, unit, ticks in [
        (0, 17, 109, "glucose", "Change (mg/dL)", (0, 30, 60, 90)),
        (1, 141, 226, "appeared", "Total from drink (g)", (0, 20, 40, 60)),
    ]:
        txt(a, x0, 22, unit, 8.3, muted)

        def pos(value, top=ticks[-1]):
            return 111 - 76 * np.asarray(value) / top

        for value in ticks:
            y = pos(value)
            txt(a, x0 - 4, y, str(value), 8.05, muted, "right")
            bar(a, x0, x1, y, fine if value else muted)
        xx = np.linspace(x0, x1, 121)
        for t in (0, 60, 120):
            txt(a, xx[t], 125, ("0", "60", "120 min")[t // 60], 8.25, muted, "center")
        traces = [np.asarray(envelope[key][field]) for key in ("low", "high")]
        if panel == 0:
            np.testing.assert_allclose(*traces, rtol=0, atol=1e-8)
            a.plot(xx, pos(traces[0]), color=blue, lw=1.85)
            a.plot(xx, pos(traces[1]), color=red, ls=(0, (2.4, 2.2)), lw=1.85)
            txt(a, 60, 96, "Same curve", 8.4, color, ha="center")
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
                    ms=4.8,
                    mfc=ink,
                    mec="white",
                    mew=0.5,
                )
                txt(a, x1 + 5, y[-1], f"{data[-1]:.1f}", 8.5, ink, bold=True)
    txt(a, 263, 22, "People in training", 8.4, muted)
    for right, k in ((382, "3"), (433, "11")):
        txt(a, right, 22, k, 8.5, muted, "right", bold=True)
    bar(a, 263, 436, 30, muted)
    bar(a, 263, 436, 72, fine)
    for yy, k, name in [
        (39, "scaled", "Scale only"),
        (52, "response", "Linear gains"),
        (65, "flexible", "Flexible gains"),
        (81, "scalar", "Scalar regression"),
        (94, "pointwise", "Timewise regression"),
        (107, "raw", "Visit average"),
        (120, "shrunk", "Partial correction"),
    ]:
        ink = blue if k == "flexible" else (teal if k == "shrunk" else color)
        strong = ink != color
        txt(a, 263, yy, name, 8.45, ink, bold=strong)
        for right, key in ((382, "3"), (433, "11")):
            v = reports[key]["results"]["mae"]["mean"][k]
            txt(a, right, yy, f"{v:.4f}", 8.6, ink, "right", bold=strong)
    put(fig, "hwm-response")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    os.environ["PAPER_OUT"] = str(args.out.resolve())
    response()


if __name__ == "__main__":
    main()
