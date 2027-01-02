# SPDX-License-Identifier: MIT
"""Balanced order and reassignment controls at double-column print width."""

from language_plots import bar, dot, page, title
from plots import blue, color, fine, muted, put, read, red, teal, txt

MODELS = (("e5", "E5, quantized"), ("full", "E5, float"), ("mini", "MiniLM"))


def position():
    fig, a = page(141)
    title(a, 2, "A", "Profile disagreement (%)")
    title(a, 300, "B", "Change in agreement gap")
    for l, r in ((2, 289), (300, 438)):
        bar(a, l, r, 16, muted)
        bar(a, l, r, 35, muted)
        bar(a, l, r, 139, muted)
        for y in (69.5, 104.5):
            bar(a, l, r, y)
    txt(a, 2, 25, "Encoder", 8, muted)
    txt(a, 62, 25, "Form", 8, muted)
    for k in (0, 50, 100):
        x = 98 + 0.71 * k
        txt(a, x, 25, str(k), 7.7, muted, "center")
        a.plot([x, x], [35, 139], lw=0.49, c=fine, zorder=-2)
    for x, label, c, m in ((215, "Single", blue, "o"), (253, "Mean", teal, "D")):
        dot(a, x - 28, 25, c, m)
        txt(a, x, 25, label, 8, c, "right", bold=True)
    txt(a, 289, 25, "Order", 8, muted, "right")

    def axis(value):
        return 322 + 3.36 * value

    for k in (-5, 0, 10, 20):
        x = axis(k)
        txt(a, x, 25, str(k).replace("-", "−"), 7.7, muted, "center")
        a.plot([x, x], [35, 139], lw=0.57, c=fine if k else muted, zorder=-2)
    txt(a, 438, 25, "pp", 8, muted, "right")
    for j, (model, name) in enumerate(MODELS):
        s = read("positions-" + model + ".json")["731421"]["estimates"]
        t = read("order-" + model + ".json")["731421"]["pairs"]
        txt(a, 2, 52.4 + j * 34.7, name, 8.0, color, bold=True)
        for i, (tag, form) in enumerate((("full", "Full"), ("status", "Status"))):
            y = 43.8 + j * 34.7 + 17.3 * i
            txt(a, 62, y, form, 8)
            v, w, u = (
                100 * s[tag + "." + k + ".tv"]["mean"]
                for k in ("language", "mean_kernel", "order")
            )
            x1, x2 = 98 + 0.71 * v, 98 + 0.71 * w
            # At nearly equal values, use a vertical offset while
            # preserving both positions on the numeric axis.
            offset = 2.35 if abs(x1 - x2) < 5 else 0.0
            a.plot([x1, x2], [y - offset, y + offset], c=muted, lw=0.93, zorder=-1)
            dot(a, x2, y + offset, teal, "D")
            dot(a, x1, y - offset, blue, "o")
            for x, z, ink in ((215, v, blue), (253, w, teal), (289, u, color)):
                txt(a, x, y, f"{z:.2f}", 8.15, ink, "right")
            row = t[tag]["change"]["gap"]
            lo, q, hi = [100 * row[k] for k in ("low", "mean", "high")]
            if axis(lo) < 302 or axis(hi) > 403:
                raise ValueError("Scale out of range")
            ink = blue if q >= 0 else red
            a.plot([axis(lo), axis(hi)], [y, y], color=ink, lw=1)
            for z in (lo, hi):
                a.plot([axis(z)] * 2, [y - 2.1, y + 2.1], color=ink, lw=0.73)
            a.plot(axis(q), y, mfc=ink, marker="o", mec="white", mew=0.51, ms=4.7)
            txt(a, 438, y, f"{q:+.2f}".replace("-", "−"), 8.1, ink, "right")
    put(fig, "hwm-orders")
