"""Render paired language controls and common-case bounds from frozen reports."""

from matplotlib.patches import Rectangle

from plots import blue, color, fine, muted, plt, put, read, red, txt

SERIES = (("e5", "E5", blue, "o"), ("mini", "MiniLM", red, "D"))
DATA = {model: read("wording-" + model + ".json") for model, *_ in SERIES}


def metrics(model, key, second=False):
    info = DATA[model]["4753802" if second else "731421"]["statistics"][key]
    return [info[k] * 100 for k in ("mean", "low", "high")]


def page(height):
    width = 440
    fig = plt.figure(figsize=(width / 72, height / 72))
    a = fig.add_axes((0, 0, 1, 1))
    a.set(xlim=(0, width), ylim=(height, 0))
    a.axis("off")
    return fig, a


def bar(a, x, x2, y, shade=fine, lw=0.55):
    a.plot((x, x2), (y, y), color=shade, lw=lw, zorder=-1)


def entry(a, x, y, positive, ink):
    """A check indicates a positive code, an empty box just its absence."""
    a.add_patch(
        Rectangle(
            (x - 3.05, y - 3.05),
            6.1,
            6.1,
            facecolor=ink if positive else "white",
            edgecolor=ink if positive else "#90A6AF",
            linewidth=0.54,
        )
    )
    if positive:
        a.plot(
            [x - 1.85, x - 0.48, x + 1.91],
            [y - 0.05, y + 1.52, y - 1.55],
            lw=0.84,
            color="white",
        )


def dot(a, x, y, ink, shape):
    a.plot(
        x,
        y,
        marker=shape,
        ms=4.4 if shape == "o" else 3.8,
        ls="none",
        mec=ink,
        mew=1,
        mfc=ink if shape == "o" else "white",
        zorder=3,
    )


def title(a, x, letter, label):
    txt(a, x, 7, letter, 9.1, blue, bold=True)
    txt(a, x + 13, 7, label, 9.1, bold=True)


def wording():
    fig, a = page(165)
    title(a, 2, "A", "All 256 profiles equally likely")
    fields = (
        "Impaired consciousness",
        "Visible infarct on CT",
        "Facial deficit",
        "Arm or hand deficit",
        "Leg or foot deficit",
        "Dysphasia",
        "Hemianopia",
        "Visuospatial deficit",
    )
    centers = [116, 165]
    for (m, label, ink, _), center in zip(SERIES, centers, strict=True):
        txt(a, center, 23, label, 8.5, ink, ha="center", bold=True)
        bar(a, center - 19, center + 19, 30, ink, 0.55)
        for dx, lang in [(-10, "en"), (10, "ko")]:
            x = center + dx
            txt(a, x, 37, lang.upper(), 7.9, muted, ha="center")
            selected = DATA[m]["balanced"]["winners"][lang + "_full_forward"][
                "selected"
            ]
            assert len(selected) == 1
            for j in range(8):
                entry(a, x, 52 + j * 12.35, selected[0] & (1 << j), ink)
    for j, field in enumerate(fields):
        txt(a, 2, 52 + 12.35 * j, field, 8.2)
    bar(a, 2, 184, 44)
    bar(a, 2, 184, 146)
    txt(a, 2, 156, "Findings that differ", 8.2, bold=True)
    for (m, _, ink, _), x in zip(SERIES, centers, strict=True):
        en, ko = [
            DATA[m]["balanced"]["winners"][lang + "_full_forward"]["selected"][0]
            for lang in ("en", "ko")
        ]
        txt(
            a, x, 156, f"{(en ^ ko).bit_count()} of 8", 8.3, ink, ha="center", bold=True
        )

    x0 = 201
    title(a, x0, "B", "Profile changes across 6,051 stroke records")
    lo, hi = 289, 366
    num = [395, 437]

    def point(v):
        return lo + (hi - lo) * v / 100

    for (m, label, ink, marker), x in zip(SERIES, num, strict=True):
        dot(a, x - (15 if m == "e5" else 34), 24, ink, marker)
        txt(a, x, 24, label, 8.3, ink, ha="right", bold=True)
    for t in (0, 25, 50, 75, 100):
        txt(
            a, point(t), 24, str(t) + ("%" if t == 100 else ""), 7.6, muted, ha="center"
        )
        a.plot([point(t)] * 2, [31, 161], color=fine, lw=0.48, zorder=-1)
    txt(a, x0, 24, "What changes", 8.2, muted)
    bar(a, x0, 438, 31, muted, 0.57)
    sections = [
        (
            40,
            "Language",
            (
                ("Complete", "language.full_forward.tv"),
                ("Reversed", "language.full_reverse.tv"),
                ("Positive list", "language.list_forward.tv"),
            ),
        ),
        (
            92,
            "Order",
            (("English", "order.en_full.tv"), ("Korean", "order.ko_full.tv")),
        ),
        (
            131,
            "Candidate sample",
            (("English", "resample.en.tv"), ("Korean", "resample.ko.tv")),
        ),
    ]
    for y, name, keys in sections:
        txt(a, x0, y, name, 8.3, color, bold=True)
        for index, (item, key) in enumerate(keys):
            cy = y + 13 + 13 * index
            txt(a, x0 + 8, cy, item, 8.1, muted)
            for z, ((m, _, ink, marker), x) in enumerate(zip(SERIES, num, strict=True)):
                value, _, _ = metrics(m, key, key.startswith("resample."))
                py = cy + (-2 if z == 0 else 2)
                dot(a, point(value), py, ink, marker)
                txt(a, x, cy, f"{value:.1f}", 8.1, ink, ha="right")
    put(fig, "hwm-wording")
