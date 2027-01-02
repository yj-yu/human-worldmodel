# SPDX-License-Identifier: MIT
"""Compare paired and reassigned profiles after subtracting a balanced baseline."""

from language_plots import bar, page, title
from plots import blue, color, fine, muted, put, read, red, txt


def agreement():
    d = read("null.json")["731421"]
    fig, a = page(117)
    title(a, 2, "A", "Agreement between English and Korean selections")
    title(a, 319, "B", "No positive entries")
    for left, right in ((2, 305), (319, 438)):
        bar(a, left, right, 16, muted, 0.55)
        bar(a, left, right, 114, muted, 0.55)
    for x, y, label, align in (
        (2, 39, "Encoder", "left"),
        (97, 24, "Original (%)", "center"),
        (175, 24, "Centered (%)", "center"),
        (258, 24, "Change in gap (pp)", "center"),
    ):
        txt(a, x, y, label, 8, muted, align)
    for x in (62, 140, 212):
        bar(a, x, x + (69 if x < 200 else 93), 31)
    for x in (77, 155):
        txt(a, x, 39, "Paired", 7.7, muted, "center")
        txt(a, x + 35, 39, "Shuffled", 7.7, muted, "center")

    def scale(x):
        return 243 + 2.13 * x

    for x in (-10, 0, 10):
        xp = scale(x)
        a.plot([xp, xp], [46, 114], color=muted if x == 0 else fine, lw=0.53)
        txt(
            a,
            xp,
            39,
            ("−10" if x < 0 else "0" if x == 0 else "+10"),
            7.7,
            muted,
            "center",
        )
    bar(a, 2, 305, 46, muted, 0.55)
    for y, model, label in (
        (58, "e5", "E5, quantized"),
        (80, "full", "E5, float"),
        (102, "mini", "MiniLM"),
    ):
        txt(a, 2, y, label, 8.0, color, bold=True)
        for j, tag in enumerate(("original", "centered")):
            m = d[model]["pairs"]["full_forward"][tag]
            for x, key in ((89, "matched"), (123, "shuffled")):
                txt(
                    a, x + 78 * j, y, f"{100 * m[key]['mean']:.2f}", 8.2, color, "right"
                )
        v, lo, hi = [
            100 * d[model]["pairs"]["full_forward"]["change"]["gap"][k]
            for k in ("mean", "low", "high")
        ]
        ink = blue if lo > 0 else red if hi < 0 else color
        a.plot(
            [scale(lo), scale(hi)], [y, y], color=ink, lw=1.3, solid_capstyle="round"
        )
        a.plot([scale(v)], [y], marker="o", ms=3, mew=0, mfc=ink, zorder=4)
        txt(a, 305, y, f"{v:+.2f}".replace("-", "−"), 7.9, ink, "right")
    g = d["full"]["estimates"]
    u = d["bank"]
    for y, label, rate in (
        (25, "Patient records", u["zero_record"]["mean"]),
        (39, "Candidate draws", u["zero"]["mean"]),
        (53, "At least one in bank", u["available"]["mean"]),
        (83, "English", g["en_full_forward.centered.zero"]["mean"]),
        (95, "Korean", g["ko_full_forward.centered.zero"]["mean"]),
        (108, "Both languages", g["full_forward.centered.both_zero"]["mean"]),
    ):
        txt(a, 319, y, label, 8.2)
        txt(a, 438, y, f"{100 * rate:.2f}%", 8.2, color, "right")
    bar(a, 319, 438, 60)
    txt(a, 319, 69, "Centered E5, float", 8.2, color, bold=True)
    put(fig, "hwm-control")
