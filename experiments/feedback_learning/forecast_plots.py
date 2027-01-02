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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, required=True, help="folder for transparent PDFs"
    )
    args = parser.parse_args()
    os.environ["PAPER_OUT"] = str(args.out.resolve())
    selection()


if __name__ == "__main__":
    main()
