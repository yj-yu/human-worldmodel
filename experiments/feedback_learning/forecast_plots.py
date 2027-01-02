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


def selection():
    """Lengths correspond to the two terms of the one-case decomposition."""
    from language_plots import bar
    from matplotlib.patches import Rectangle
    from plots import blue, color, muted, plt, put, txt

    data = read("displays")
    raw = data["last"]["displays"]
    learned = data["hybrid"]["displays"]
    pale = "#C2DCEB"
    fig = plt.figure(figsize=(215 / 72, 103 / 72))
    a = fig.add_axes((0, 0, 1, 1))
    a.set(xlim=(0, 215), ylim=(103, 0))
    a.axis("off")
    for x, k, ink in ((2, "Brier score", blue), (67, "Sampling variance", pale)):
        a.add_patch(Rectangle((x, 3.5), 7, 7, facecolor=ink, edgecolor="none"))
        txt(a, x + 10, 7, k, 8.1, color)
    txt(a, 213, 7, "Mismatch", 8.05, muted, "right")
    bar(a, 2, 213, 15, muted)
    items = (
        ("Carry, uniform", raw["uniform"]),
        ("Hybrid, uniform", learned["uniform"]),
        ("Hamming", learned["hamming"]),
        ("English", learned["en"]),
        ("Korean", learned["ko"]),
    )
    for j, (label, stats) in enumerate(items):
        y = [24.5, 41, 61, 77, 93][j]
        b, v, m = [stats[k] for k in ("brier", "mean_variance", "mismatch")]
        if abs(b + v - m) > 2e-10 or m > 0.45 or b < 0.15:
            raise ValueError("Unexpected score or label scale")
        origin = 64
        width = 247
        txt(a, 2, y, label, 8.45)
        a.add_patch(
            Rectangle((origin, y - 6), width * b, 12, facecolor=blue, edgecolor="none")
        )
        a.add_patch(
            Rectangle(
                (origin + width * b, y - 6),
                width * v,
                12,
                facecolor=pale,
                edgecolor="none",
            )
        )
        txt(a, origin + width * b - 3, y, f"{b:.3f}", 8.05, "white", "right", bold=True)
        txt(a, 213, y, f"{m:.3f}", 8.5, color, "right")
    bar(a, 2, 213, 51, muted, 0.4)
    bar(a, 2, 213, 102, muted)
    put(fig, "hwm-direction")


def transport_panel():
    """Separate eligibility for levels and joint coverage on the same four rows."""
    from language_plots import bar, page, title
    from plots import blue, color, fine, muted, put, red, teal, txt

    transfer = read("transfer")
    follow = read("pairs_transfer")
    fig, a = page(122)
    title(a, 98, "A", "Reduction in scaled error")
    title(a, 255, "B", "All seven tests covered")
    txt(a, 2, 24, "Cohort", 8.15, muted)
    txt(a, 52, 24, "Inputs", 8.15, muted)
    for col in ((2, 90), (98, 242), (255, 438)):
        bar(a, *col, 34, muted)
        bar(a, *col, 120, muted)
        bar(a, *col, 77, fine)

    def sx(z):
        return 101 + 530 * z

    for k in (0, 0.05, 0.10, 0.15, 0.20):
        x = sx(k)
        txt(a, x, 24, str(int(k)) if k == 0 else f"{k:.2f}", 7.95, muted, "center")
        a.plot([x, x], [34, 120], lw=0.5, c=fine, zorder=-3)

    def cx(r):
        return 267 + (r - 0.4) * 265

    for k in (40, 50, 60, 70, 80, 90, 100):
        x = cx(k / 100)
        a.plot(
            [x, x],
            [34, 120],
            lw=0.78 if k == 90 else 0.47,
            c=muted if k == 90 else fine,
            linestyle=(0, (2, 1.6)) if k == 90 else "-",
            zorder=-3,
        )
        txt(
            a,
            x,
            24,
            str(k) + ("%" if k == 100 else ""),
            7.95,
            muted,
            "center",
            bold=k == 90,
        )
    for j, (cohort, method) in enumerate(
        (("c", "masked"), ("c", "refit"), ("eicu", "masked"), ("eicu", "refit"))
    ):
        y = (45, 66, 88, 109)[j]
        cells = transfer[cohort]["panels"]["seven"]
        entry = cells["contrasts"][method + "-last"]
        mean = -entry["difference"]
        lo, hi = -entry["ci95"][1], -entry["ci95"][0]
        if not 0 < lo < mean < hi < 0.2:
            raise ValueError("Reduction out of bounds")
        if j % 2 == 0:
            txt(a, 2, y, "Adult C" if cohort == "c" else "eICU", 8.35, color, bold=True)
        txt(a, 52, y, method.capitalize(), 8.3)
        bar(a, sx(lo), sx(hi), y, blue, 1.2)
        for x in (lo, hi):
            a.plot([sx(x)] * 2, [y - 2.7, y + 2.7], c=blue, lw=0.8)
        a.plot(sx(mean), y, marker="o", ms=5, mew=0.58, mfc=blue, mec="white")
        txt(a, 242, y, f"{mean:.3f}", 8.15, blue, "right", bold=True)
        values = follow[cohort]["coverage"][method]
        left, right = (values[k]["joint_coverage"] for k in ("eligible", "maximum"))
        if not 0.40 < left < 0.6 or not 0.80 < right < 0.90:
            raise ValueError("Check coverage scale")
        bar(a, cx(left), cx(right), y, muted, 0.8)
        a.plot(cx(left), y, marker="D", mfc="white", mec=red, mew=1, ms=4.2)
        a.plot(cx(right), y, marker="s", mfc=teal, mec="white", mew=0.55, ms=5)
        txt(
            a,
            cx(left) - 6,
            y,
            f"{100 * left:.1f}",
            8.25,
            red,
            "right",
            bbox={"fc": "white", "ec": "none", "pad": 0.3},
        )
        txt(
            a,
            cx(right) + 6,
            y,
            f"{100 * right:.1f}",
            8.25,
            teal,
            bbox={"fc": "white", "ec": "none", "pad": 0.3},
        )
    put(fig, "hwm-transport")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, required=True, help="folder for transparent PDFs"
    )
    args = parser.parse_args()
    os.environ["PAPER_OUT"] = str(args.out.resolve())
    selection()
    transport_panel()


if __name__ == "__main__":
    main()
