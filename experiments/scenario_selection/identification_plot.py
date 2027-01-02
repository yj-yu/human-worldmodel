# SPDX-License-Identifier: MIT
"""Unrestricted and bounded changes under a fixed forecast."""

from language_plots import bar, dot, page, title
from plots import blue, color, fine, muted, put, read, red, teal, txt

FIELDS = (
    ("impaired", "Impaired consciousness"),
    ("spatial", "Visuospatial deficit"),
    ("arm", "Arm or hand deficit"),
    ("visual", "Hemianopia"),
    ("leg", "Leg or foot deficit"),
    ("face", "Facial deficit"),
    ("language", "Dysphasia"),
    ("visible", "Visible infarct on CT"),
)


def identification():
    doc = read("vector.json")["731421"]
    bank = read("balance.json")["731421"]
    if doc["n"] != bank["n"] or doc["seed"] != bank["seed"]:
        raise ValueError("Different samples")
    fig, a = page(162)
    title(a, 2, "A", "Banks admitting both extremes (%)")
    title(a, 268, "B", "Bounded frequency range (%)")
    for l, r in ((2, 255), (268, 438)):
        bar(a, l, r, 16, muted)
        bar(a, l, r, 33, muted)
        bar(a, l, r, 160, muted)
    txt(a, 2, 25, "Finding", 8, muted)
    for x, label, ink, marker, dx in (
        (213, "Risk", blue, "o", 23),
        (255, "All five", red, "D", 32),
    ):
        dot(a, x - dx, 25, ink, marker)
        txt(a, x, 25, label, 8.1, ink, "right", bold=True)
    txt(a, 403, 25, "Low", 8.05, muted, "right")
    txt(a, 438, 25, "High", 8.05, muted, "right")
    for x0, x1 in ((104, 174), (270, 368)):
        for q in (0, 0.5, 1):
            pos = x0 + (x1 - x0) * q
            txt(a, pos, 25, str(round(q * 100)), 7.55, muted, "center")
            a.plot([pos, pos], [33, 160], lw=0.48, c=fine, zorder=-1)
    r = doc["estimates"]
    for j, (field, name) in enumerate(FIELDS):
        y = 42 + j * 15.6
        txt(a, 2, y, name, 8.0)
        one, many = [r[k + "." + field + ".both"]["mean"] for k in ("scalar", "vector")]
        if many > one + 1e-7:
            raise ValueError("Vector outside the scalar region")
        x, y1 = 104 + 70 * many, 104 + 70 * one
        bar(a, x, y1, y, muted, 0.82)
        a.plot(
            x,
            y,
            marker="D",
            mfc="white",
            mec=red,
            ms=4.0,
            mew=0.95,
            ls="none",
            zorder=3,
        )
        a.plot(
            y1,
            y,
            marker="o",
            mfc=blue,
            mew=0,
            ms=2.65 if y1 - x < 3 else 4.2,
            ls="none",
            zorder=4,
        )
        txt(a, 213, y, f"{100 * one:.2f}", 8.1, blue, "right")
        txt(a, 255, y, f"{100 * many:.2f}", 8.1, red, "right")
        center = r[field + ".bank"]["mean"]
        radius = bank["estimates"][field + ".vector"]["mean"] / 2
        lo, hi = center - radius, center + radius
        if not 0 <= lo <= center <= hi <= 1:
            raise ValueError("Invalid rate interval")
        a.plot(
            [270 + 98 * lo, 270 + 98 * hi],
            [y, y],
            color=teal,
            lw=2,
            solid_capstyle="butt",
        )
        a.plot([270 + 98 * center], [y], marker="s", ms=4, color=teal)
        for z in (lo, hi):
            a.plot([270 + 98 * z] * 2, [y - 2.35, y + 2.35], color=teal, lw=0.76)
        txt(a, 403, y, f"{100 * lo:.2f}", 8.1, color, "right")
        txt(a, 438, y, f"{100 * hi:.2f}", 8.1, color, "right")
    put(fig, "hwm-identification")
