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


def sizes():
    import numpy as np
    from language_plots import bar, page
    from plots import blue, color, fine, muted, put, red, txt

    from screen_size import rare_bound

    data = read("screen_size")["cohorts"]
    optimum = read("screen_triples")["cohorts"]
    fig, a = page(125)
    heading(a, 1.5, 7, "A", "One test")
    heading(a, 152, 7, "B", "2012 test set C")
    heading(a, 300, 7, "C", "eICU")
    for x, ink, label in [(348, blue, "Mean"), (391, red, "Each")]:
        a.plot([x, x + 10], [7, 7], color=ink, lw=4, solid_capstyle="butt")
        txt(a, x + 14, 7, label, 8.4, color)
    txt(a, 17, 20, "Lower bound (cases)", 8.15, muted)

    def step(m):
        return 94 - 8.6 * (np.asarray(m) - 1)

    xx = lambda k: 17 + 112 * np.asarray(k) / 64
    for m in (1, 2, 4, 6, 8):
        txt(a, 12, step(m), str(m), 8.2, muted, "right")
        bar(a, 17, 129, step(m), muted if m == 1 else fine)
    for x in (0, 16, 32, 48, 64):
        txt(a, xx(x), 104, str(x), 8.1, muted, "center")
    a.plot(17, step(1), marker="o", ms=4.2, mfc="white", mec=red)
    bins = np.arange(1, 65)
    limit = np.array([rare_bound([x], 128) for x in bins])
    a.step(xx(bins), step(limit), where="mid", lw=1.6, color=red)
    txt(a, 73, 118, "Minority count out of 128", 8.2, muted, "center")
    for site, start in (("c", 169), ("eicu", 317)):
        row = data[site]["raw"]
        n = row["n"]
        avg = optimum[site]["raw"]
        assert avg["certified"] == n and row["each"]["certified"] == n

        def height(x):
            return 94 - 100 * np.asarray(x)

        txt(a, start, 20, "Share of banks (%)", 8.15, muted)
        for tick in [0, 20, 40, 60]:
            y = height(tick / 100)
            txt(a, start - 4, y, str(tick), 8.1, muted, "right")
            bar(a, start, start + 119, y, fine if tick else muted)
        for j in range(2, 9):
            x = start + 9 + 16.6 * (j - 2)
            for dx, key, ink in ((-3, avg, blue), (3, row["each"], red)):
                value = key["achieved_histogram"][j - 1] / n
                if value:
                    a.plot(
                        [x + dx, x + dx],
                        [94, height(value)],
                        lw=5.2,
                        solid_capstyle="butt",
                        color=ink,
                    )
            txt(a, x, 104, str(j), 8.2, muted, "center")
        txt(a, start + 59.5, 118, "Minimum cases", 8.2, muted, "center")
    put(fig, "hwm-size")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, required=True, help="folder for transparent PDFs"
    )
    args = parser.parse_args()
    os.environ["PAPER_OUT"] = str(args.out.resolve())
    sizes()


if __name__ == "__main__":
    main()
