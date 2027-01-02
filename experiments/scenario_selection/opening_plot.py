# SPDX-License-Identifier: MIT
"""Plot two actual selected openings and the cost of sharing a profile."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from matplotlib.font_manager import FontProperties

from language_plots import DATA, bar, dot, metrics
from plots import blue, color, fine, muted, plt, put, red, txt


def openings(path):
    """Decode the two winning texts from the digest-checked, synthetic note file."""
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != DATA["e5"]["notes"]:
        raise ValueError("Recreate the controlled notes with encode_notes.mjs")
    notes = json.loads(data)
    values = []
    for lang in ("en", "ko"):
        key = lang + "_full_forward"
        (index,) = DATA["e5"]["balanced"]["winners"][key]["selected"]
        values.append(notes[key][index].split(". ", 1)[0] + ".")
    if values != ["Impaired consciousness was recorded.", "의식 저하 기록 없음."]:
        raise ValueError("Check the two texts and the English gloss")
    return values


def opening(path, font):
    en, ko = openings(path)
    if (
        hashlib.sha256(font.read_bytes()).hexdigest()
        != "76f45ef4a6bcff344c837c95a7dcc26e017e38b5846d5ae0cdcb5b86be2e2d31"
    ):
        raise ValueError("Expected the documented Nanum Gothic font")
    width, height = 208, 157
    fig = plt.figure(figsize=(width / 72, height / 72))
    a = fig.add_axes((0, 0, 1, 1))
    a.set(xlim=(0, width), ylim=(height, 0))
    a.axis("off")
    txt(a, 1, 6, "A", 9.0, blue, bold=True)
    txt(a, 14, 6, "First sentence of each E5 selection", 9.0, bold=True)
    for y, key in ((20, "EN"), (32, "KO")):
        txt(a, 1, y, key, 8.0, muted, bold=True)
    txt(a, 20, 20, en, 8.8)
    txt(a, 20, 32, ko, 9.0, fontproperties=FontProperties(fname=font))
    txt(a, 20, 44, "No record of impaired consciousness.", 8.55, muted, style="italic")
    bar(a, 1, 207, 53, muted, 0.48)
    txt(a, 1, 64, "B", 9.0, blue, bold=True)
    txt(a, 14, 64, "Least disagreement", 9.0, bold=True)
    for x, ink, symbol, name in ((122, blue, "o", "E5"), (158, red, "D", "MiniLM")):
        dot(a, x, 64, ink, symbol)
        txt(a, x + 6, 64, name, 8.4, ink, bold=True)

    def xcoord(budget):
        return 28 + 14.75 * budget

    def ycoord(p):
        return 128 - 0.51 * p

    for tick in (100, 50, 0):
        y = ycoord(tick)
        txt(a, 22, y, str(tick) + "%", 8.0, muted, "right")
        bar(a, 26, 178, y, muted if tick == 0 else fine)
    budgets = (0, 1, 2, 5, 10)
    for b in budgets:
        txt(a, xcoord(b), 138, str(b), 8.0, muted, "center")
    txt(a, 101.75, 150, "Allowed loss of similarity gain (%)", 8.5, color, "center")

    for name, ink, shape, dy in (("e5", blue, "o", -2), ("mini", red, "D", 4)):
        x = [xcoord(b) for b in budgets]
        p = [metrics(name, "common.disagreement." + str(b))[0] for b in budgets]
        if p[0] != metrics(name, "language.full_forward.tv")[0]:
            raise ValueError("Zero-budget disagreement mismatch")
        y = [ycoord(v) for v in p]
        a.plot(x, y, lw=1.15, color=ink)
        for xx, yy in zip(x, y, strict=True):
            dot(a, xx, yy, ink, shape)
        label = f"{p[-1]:.2f}%" if p[-1] else "0%"
        txt(a, 180, y[-1] + dy, label, 8.1, ink, bold=True)
    put(fig, "hwm-opening")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("notes", type=Path)
    parser.add_argument(
        "--font", type=Path, required=True, help="NanumGothic-Regular.ttf, see README"
    )
    args = parser.parse_args()
    opening(args.notes, args.font)
