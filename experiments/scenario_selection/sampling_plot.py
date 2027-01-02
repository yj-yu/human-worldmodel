# SPDX-License-Identifier: MIT
"""Feasibility in the model versus availability in a fresh sample."""

from math import log10

from language_plots import bar, page, title
from plots import blue, color, fine, muted, put, read, red, teal, txt

LABELS = (
    ("strict", "Positive", blue, "o"),
    ("quarter", "25%", teal, "s"),
    ("close", "45%", red, "D"),
)


def rare():
    doc = read("integrated.json")
    freq = read("counts.json")
    if doc["n"] != freq["n"]:
        raise ValueError("Different evaluation sets")
    fig, a = page(132)
    title(a, 2, "A", "Records admitting both pairs")
    title(a, 221, "B", "Expected matches per million banks")
    for l, r in ((2, 207), (221, 438)):
        bar(a, l, r, 16, muted)
        bar(a, l, r, 130, muted)
    txt(a, 2, 42, "Weight", 8, muted)
    txt(a, 92, 26, "All states", 7.95, muted, "center")
    txt(a, 92, 42, "59,049", 7.95, muted, "center")
    txt(a, 167, 26, "256 draws", 7.95, muted, "center")
    bar(a, 67, 117, 34)
    bar(a, 128, 207, 34)
    for x, lab in ((143, "First"), (188, "Fresh")):
        txt(a, x, 42, lab, 7.95, muted, "center")
    bar(a, 2, 207, 50, muted)
    left = 259

    def sy(q):
        return 109 - 13.6 * (1 + log10(q))

    for j in (-1, 0, 1, 2, 3, 4, 5):
        y = sy(10**j)
        bar(a, left, 386, y, fine, 0.47)
        txt(a, left - 6, y, f"{10**j:,}", 7.65, muted, "right")
    txt(a, 222, 120, "Draws", 7.95, muted)
    for j, n in enumerate((64, 256, 1024, 4096)):
        x = left + j * 41
        txt(a, x, 120, f"{n:,}", 7.95, muted, "center")
    for row, (tag, label, ink, marker) in enumerate(LABELS):
        y = 64 + 26 * row
        a.plot(5, y, marker=marker, mfc=ink, mec=ink, ms=3.7)
        txt(a, 14, y, label, 8.1, ink, bold=True)
        for x, key in ((106, "integrated"), (151, "731421"), (197, "4753802")):
            count = doc[key]["counts"][tag + ".possible"]
            txt(a, x, y, f"{count:,}", 8.6, color, "right")
        if row < 2:
            bar(a, 2, 207, y + 13, fine)
        points = []
        for j, n in enumerate((64, 256, 1024, 4096)):
            t = freq["estimates"][tag + "." + str(n)]
            mean, lo, hi = (1e6 * t[k] for k in ("mean", "low", "high"))
            if not 0.05 <= lo <= mean <= hi <= 120000:
                raise ValueError("Axis limits")
            x = left + j * 41
            points.append((x, sy(mean)))
            a.plot([x, x], [sy(lo), sy(hi)], color=ink, lw=0.76)
            for z in (lo, hi):
                bar(a, x - 2, x + 2, sy(z), ink, 0.76)
        x, y = zip(*points, strict=True)
        a.plot(x, y, color=ink, lw=1.02, marker=marker, ms=4.3, mew=0.55, mec="white")
        txt(a, 393, (26.0, 39.0, 51.0)[row], label, 8.1, ink, bold=True)
        a.plot([x[-1] + 3, 391], [y[-1], (26.0, 39.0, 51.0)[row]], color=ink, lw=0.6)
        if row == 2:
            v = freq["estimates"][tag + ".256"]["mean"] * 1e6
            txt(a, x[1] + 7, y[1] + 5, f"{v:.2f}", 8, ink, bold=True)
    put(fig, "hwm-sampling")
