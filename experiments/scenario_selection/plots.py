"""Render vector plots directly from the aggregate study outputs."""

import json
import os
from pathlib import Path

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D

ROOT = Path(__file__).parent
REPORT = ROOT / "report"
OUT = Path(os.environ.get("PAPER_OUT", ROOT / "plots"))
OUT.mkdir(exist_ok=True, parents=True)


def read(f):
    return json.loads((REPORT / f).read_text())


IST = read("ist-pairs-731421.json")
SUP = read("support.json")["analyses"]
BUD = read("budgets.json")
R = SUP["age_sex"]["methods"]["ridge"]
T = SUP["age_sex"]["methods"]["tree"]
color = "#182D3D"
muted = "#415866"
fine = "#D8DFE3"
blue = "#175589"
red = "#B4401C"
teal = "#007865"
gray = "#677988"
purple = "#72558F"
plt.rcParams.update(
    {
        "font.family": "Liberation Sans",
        "font.size": 8.4,
        "text.color": color,
        "axes.linewidth": 0.52,
        "axes.labelcolor": color,
        "axes.edgecolor": muted,
        "xtick.color": muted,
        "ytick.color": muted,
        "xtick.labelsize": 7.9,
        "ytick.labelsize": 7.9,
        "xtick.major.width": 0.45,
        "ytick.major.width": 0.45,
        "xtick.major.size": 2.8,
        "ytick.major.size": 2.8,
        "xtick.major.pad": 2.5,
        "ytick.major.pad": 2.5,
        "lines.linewidth": 1.3,
        "lines.markersize": 3.6,
        "lines.solid_capstyle": "round",
        "pdf.fonttype": 42,
        "ps.fonttype": 42,
        "svg.fonttype": "none",
        "axes.unicode_minus": True,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.axisbelow": True,
        "savefig.facecolor": "white",
    }
)


def txt(ax, x, y, t, fs=8.3, c=color, ha="left", bold=False, **kw):
    return ax.text(
        x,
        y,
        t,
        fontsize=fs,
        color=c,
        ha=ha,
        va="center",
        fontweight="bold" if bold else "normal",
        **kw,
    )


def put(fig, name):
    fig.savefig(
        OUT / (name + ".pdf"),
        metadata={
            "Creator": "Clinical simulation study",
            "CreationDate": None,
            "ModDate": None,
        },
    )
    plt.close(fig)


def grid(ax, axis="y"):
    ax.grid(axis=axis, color=fine, lw=0.52)
    ax.spines["left" if axis == "y" else "bottom"].set_visible(False)
    ax.tick_params(axis=axis, length=0)


def label(ax, letter, title, yy=1.12):
    txt(ax, -0.015, yy, letter, 9.1, blue, bold=True, transform=ax.transAxes)
    txt(ax, 0.072, yy, title, 9.1, bold=True, transform=ax.transAxes)


def mark(ax, x, y, c, m, lw=0.9, sz=4, white=False):
    ax.plot(
        x,
        y,
        m,
        ls="none",
        color=c,
        mec=c,
        mew=lw,
        mfc="white" if white else c,
        ms=sz,
        clip_on=False,
    )


def entry(c, m, t, white=False, ls="-", width=1.4):
    return Line2D(
        [0],
        [0],
        color=c,
        ms=3.8,
        marker=m,
        mfc="white" if white else c,
        mec=c,
        lw=width,
        linestyle=ls,
        label=t,
    )


def legend(fig, handles, anchor=(0.5, 0.03), n=None, fs=8.3):
    return fig.legend(
        handles=handles,
        loc="center",
        ncol=n or len(handles),
        bbox_to_anchor=anchor,
        frameon=False,
        fontsize=fs,
        handlelength=1.9,
        handletextpad=0.55,
        columnspacing=1.65,
        borderaxespad=0,
    )


def lead():
    fig = plt.figure(figsize=(3.03, 1.98))
    ax = fig.add_axes([0.35, 0.197, 0.604, 0.635])
    d = IST["rates"]
    keys = [
        ("Impaired alertness", "impaired"),
        ("Infarct on CT", "visible"),
        ("Visual field loss", "visual"),
        ("Arm + leg deficits", "arm+leg"),
        ("Facial deficit", "face"),
    ]
    # Order the display by frequency in the unselected candidate population.
    keys.sort(key=lambda e: d["uniform"][e[1]])
    ax.set_xlim(0, 100)
    ax.set_ylim(-0.35, len(keys) - 0.57)
    ax.set_xticks([0, 25, 50, 75, 100])
    grid(ax, "x")
    ax.spines["left"].set_visible(False)
    ax.tick_params(axis="y", length=0, pad=5, colors=color)
    ax.set_yticks(np.arange(len(keys)), labels=[e[0] for e in keys][::-1])
    for j, (_, key) in enumerate(keys[::-1]):
        a, b = 100 * d["uniform"][key], 100 * d["nearest_weight"][key]
        ax.plot([a, b], [j, j], lw=1.4, color="#8B9DA7")
        mark(ax, a, j, blue, "o", sz=4.3)
        mark(ax, b, j, red, "D", sz=4.1, white=True, lw=1.15)
        if key in ("impaired", "arm+leg"):
            txt(
                ax,
                max(a, b) + 4 if max(a, b) < 60 else min(a, b) - 4,
                j,
                f"{b - a:+.1f} pp".replace("-", "−"),
                7.9,
                red,
                "left" if max(a, b) < 60 else "right",
                bold=True,
                bbox={"fc": "white", "ec": "none", "pad": 0.4},
            )
    ax.set_xlabel("Share of synthetic records (%)", fontsize=8, labelpad=2.2)
    legend(
        fig,
        [
            entry(blue, "o", "All candidates", False, "none"),
            entry(red, "D", "Nearest to mean risk", True, "none"),
        ],
        (0.5, 0.935),
        fs=8.3,
    )
    put(fig, "hwm-selection")


def budgets():
    f = plt.figure(figsize=(6.29, 2.33))
    data = BUD["stroke"]
    keys = sorted(map(int, data))
    x = np.log2(keys)
    at = lambda tag: np.array([data[str(k)][tag] for k in keys])
    a = f.add_axes([0.063, 0.256, 0.409, 0.59])
    b = f.add_axes([0.566, 0.256, 0.412, 0.59])
    for ax in [a, b]:
        grid(ax)
        ax.set_xlim(-0.12, 8.12)
        ax.set_xticks(
            [0, 1, 2, 3, 4, 5, 6, 7, 8],
            ["1", "2", "4", "8", "16", "32", "64", "128", "256"],
        )
        ax.tick_params("x", labelsize=7.6)
    label(a, "A", "Brier score for the clinical outcome", 1.16)
    label(b, "B", "Mean shift in joint prevalence (pp)", 1.16)
    a.set_ylim(0.209, 0.25)
    a.set_yticks([0.21, 0.22, 0.23, 0.24, 0.25], [".21", ".22", ".23", ".24", ".25"])
    b.set_ylim(-0.14, 6.6)
    b.set_yticks([0, 2, 4, 6])
    for ax, v, w in [
        (a, at("nearest"), at("mean")),
        (b, at("mean_abs_joint") * 100, np.zeros(len(x))),
    ]:
        ax.plot(
            x,
            w,
            marker="o",
            mfc=blue,
            mec="white",
            mew=0.32,
            ms=4.35,
            color=blue,
            lw=1.55,
            clip_on=False,
        )
        ax.plot(
            x,
            v,
            marker="D",
            mfc="white",
            mec=red,
            mew=0.97,
            color=red,
            lw=1.16,
            ms=3.55,
            clip_on=False,
            ls=(0, (3.25, 1.5)),
        )
    txt(a, 4.55, 0.236, "Score gap at 256", 8, muted, ha="center")
    txt(a, 4.55, 0.231, "−0.00002", 9.25, color, ha="center", bold=True)
    txt(b, 6.22, 4.5, "6.11 pp at 256", 8.0, red, ha="center", bold=True)
    txt(
        f,
        0.519,
        0.099,
        "Number of candidates per record",
        8.2,
        ha="center",
        transform=f.transFigure,
    )
    legend(
        f,
        [
            entry(blue, "o", "All candidates"),
            entry(red, "D", "One candidate nearest the mean risk", True, "--"),
        ],
        anchor=(0.505, 0.026),
        fs=8.15,
    )
    put(f, "hwm-budgets")


def comparisons():
    fig = plt.figure(figsize=(6.29, 2.68))
    a = fig.add_axes([0.193, 0.194, 0.424, 0.639])
    b = fig.add_axes([0.716, 0.194, 0.268, 0.639])
    q = read("cohort_stroke_completion.json")["evaluation"]
    first = q["stages"]["age_sex"]["brier"]
    models = [
        (SUP[m]["methods"][k])
        for m in ("age_sex", "age_sex_disease")
        for k in ("ridge", "tree")
    ]
    scores = [[q["full"], first["integrated"]["mean"], first["single"]["mean"]]] + [
        [r["brier"][k] for k in ("observed", "integrated", "single")] for r in models
    ]
    err = read("ist-sensitivity-731421.json")["blocks"]["age_sex"]["paired"]["gap"]
    gaps = [err] + [r["paired"]["V_minus_G"] for r in models]
    names = [
        "Stroke",
        "SUPPORT, logistic",
        "SUPPORT, trees",
        "Logistic + diagnosis",
        "Trees + diagnosis",
    ]
    y = np.array([4.8, 3.62, 2.72, 1.3, 0.4])
    for ax in [a, b]:
        ax.set_ylim(-0.14, 5.36)
        grid(ax, "x")
        ax.tick_params("y", length=0, pad=5, colors=color, labelsize=8.25)
        ax.spines["left"].set_visible(False)
        for pos in [4.24, 2.0]:
            ax.axhline(pos, color=fine, lw=0.53)
    a.set_yticks(y, labels=names)
    a.set_xlim(0.17, 0.296)
    a.set_xticks(
        [0.18, 0.20, 0.22, 0.24, 0.26, 0.28], [".18", ".20", ".22", ".24", ".26", ".28"]
    )
    b.set_xlim(-0.016, 0.013)
    b.set_xticks([-0.01, 0, 0.01], ["−.01", "0", "+.01"])
    b.set_yticks([])
    b.axvline(0, color=muted, lw=0.82)
    for j, (z, gap) in enumerate(zip(scores, gaps, strict=True)):
        a.plot(z, [y[j]] * 3, lw=1.04, color="#9BADB3")
        for c, m, v, w in zip(
            [teal, blue, red], ["s", "o", "D"], z, [False, False, True], strict=True
        ):
            mark(a, v, y[j], c, m, lw=0.99, sz=4.2, white=w)
        q0 = gap["mean"]
        b.hlines(y[j], gap["low"], gap["high"], color=color, lw=1.13)
        mark(b, q0, y[j], color, "o", sz=3.6)
    label(a, "A", "Brier score", 1.147)
    txt(b, -0.015, 1.147, "B", 9.1, blue, bold=True, transform=b.transAxes)
    txt(b, 0.13, 1.147, "Variance minus gain", 9.1, bold=True, transform=b.transAxes)
    legend(
        fig,
        [
            entry(teal, "s", "Recorded", False, "none"),
            entry(blue, "o", "Integrated", False, "none"),
            entry(red, "D", "One sample", True, "none"),
        ],
        anchor=(0.365, 0.045),
        fs=8.0,
    )
    txt(
        fig,
        0.849,
        0.045,
        "Paired 95% intervals",
        8,
        muted,
        ha="center",
        transform=fig.transFigure,
    )
    put(fig, "hwm-risk")


def constraint_plot():
    """One-case optima and the unweighted opposite rank control."""
    data = read("fidelity.json")
    opt = read("moments.json")
    f = plt.figure(figsize=(6.32, 2.37))
    a = f.add_axes([0.202, 0.218, 0.302, 0.615])
    b = f.add_axes([0.608, 0.218, 0.375, 0.615])
    ref = data["stroke"]["impaired"]["estimates"]
    constraints = [
        ("No restriction", ref["closest"]),
        ("16 findings", opt["flags"]["estimates"]["lower"]),
        ("16 co-occurrences", opt["joints"]["estimates"]["lower"]),
        ("Both sets", opt["combined"]["estimates"]["lower"]),
        ("Opposite ranks", ref["mirror"]),
    ]

    def section(x, letter, title):
        txt(f, x, 0.939, letter, 9.2, blue, bold=True, transform=f.transFigure)
        txt(f, x + 0.033, 0.939, title, 9.2, color, bold=True, transform=f.transFigure)

    section(0.014, "A", "Stroke, matching each rate")
    section(0.566, "B", "SUPPORT2, preserving diagnoses")
    grid(a, "x")
    a.set_xlim(0, 10)
    a.set_ylim(-0.35, 5)
    a.spines["left"].set_visible(False)
    a.tick_params("y", length=0, pad=6, colors=color, labelsize=8.05)
    y = np.array([4.55, 3.5, 2.45, 1.40, 0])
    a.set_yticks(y, [c[0] for c in constraints])
    a.axhline(0.73, color=fine, lw=0.75)
    a.set_xticks(np.arange(0, 11, 2))
    for i, ((_, result), h) in enumerate(zip(constraints, y, strict=True)):
        v, lo, hi = [100 * np.sqrt(result[key]) for key in ("mean", "low", "high")]
        c = red if i < 4 else blue
        a.plot([0, v], [h, h], c=c, lw=1.35)
        a.plot([lo, hi], [h, h], c=c, lw=2.1)
        mark(a, v, h, c, "D" if i < 4 else "o", sz=3.6, white=i < 4)
        txt(a, v + 0.45, h, f"{v:.2f}", 7.95, c, bold=i >= 3)
    grid(b)
    b.set_xlim(0, 1)
    b.set_xticks([0, 0.25, 0.5, 0.75, 1], ["0", ".25", ".50", ".75", "1"])
    b.set_ylim(0, 5.9)
    b.set_yticks([0, 1, 2, 3, 4, 5])
    x = np.array(data["tolerance"])
    d = data["support"]["ridge"]
    mirror = 100 * np.sqrt(d["estimates"]["mirror"]["mean"])
    bound = np.sqrt(d["mean_minimum_mse"]) * 100
    b.axhline(mirror, c=blue, lw=1.25, ls=(0, (3, 2)))
    b.plot(x, bound, c=red, lw=1.5)
    mark(b, x[0], bound[0], red, "D", white=True)
    txt(b, 0.045, bound[0], f"{bound[0]:.2f} pp", 8.1, red, bold=True)
    txt(
        b,
        0.54,
        mirror + 0.47,
        f"Opposite ranks  {mirror:.2f}",
        7.9,
        blue,
        ha="center",
        bold=True,
    )
    txt(b, 0.46, 2.13, "One case", 8.15, red, "center", True)
    txt(
        f,
        0.355,
        0.041,
        "RMS risk discrepancy (pp)",
        8.3,
        color,
        "center",
        transform=f.transFigure,
    )
    txt(
        f,
        0.789,
        0.041,
        "Allowed total variation per bank",
        8.3,
        color,
        "center",
        transform=f.transFigure,
    )
    put(f, "hwm-constraint")


def exposure_plot():
    """Display the change in the equally counted tail, in percentage points."""
    report = read("exposure.json")
    line = np.array(report["thresholds"]) * 100
    f, axes = plt.subplots(1, 3, figsize=(6.67, 1.98), sharey=True)
    f.subplots_adjust(left=0.082, right=0.989, bottom=0.338, top=0.83, wspace=0.19)
    sets = (
        ("A", "Stroke", report["stroke"]),
        ("B", "SUPPORT2 logistic", report["support"]["ridge"]),
        ("C", "SUPPORT2 trees", report["support"]["tree"]),
    )
    colors = {"anchor": red, "sorted": teal}
    i = int(np.where(line == 20)[0][0])
    for ax, (letter, title, data) in zip(axes, sets, strict=True):
        label(ax, letter, title, 1.19)
        grid(ax)
        ax.set_xlim(0, 62)
        ax.set_ylim(-0.1, 16)
        ax.set_yticks([0, 5, 10, 15])
        ax.set_xticks([0, 20, 40, 60])
        ax.axvline(20, color=gray, ls=(0, (2, 2)), lw=0.75)
        base = np.array(data["tail"]["pool"])
        series = {s: 100 * (np.array(data["tail"][s]) - base) for s in colors}
        ax.fill_between(line, 0, series["sorted"], color=teal, alpha=0.14, lw=0)
        for cat, values in series.items():
            if (
                abs(values[i] / 100 - data["estimates"][cat + "_change20"]["mean"])
                > 2e-10
            ):
                raise ValueError("Pointwise estimate disagrees with the curve")
            marktype = "D" if cat == "anchor" else "o"
            ax.plot(line, values, color=colors[cat], lw=1.48)
            mark(
                ax,
                line[i],
                values[i],
                colors[cat],
                marktype,
                sz=3.6,
                white=cat == "anchor",
            )
            txt(
                ax,
                23,
                values[i] + 1.35 if cat == "anchor" else 3.95,
                f"+{values[i]:.2f}",
                7.55,
                colors[cat],
                bold=True,
            )
        ax.spines["bottom"].set_color(gray)
    axes[0].set_ylabel("Excess share (pp)", fontsize=8.15)
    f.text(
        0.53,
        0.143,
        "Threshold on distance from the bank mean (pp)",
        ha="center",
        fontsize=8.45,
    )
    legend(
        f,
        [
            entry(red, "D", "Uniform anchor", True),
            entry(teal, "o", "Smallest possible excess"),
        ],
        anchor=(0.53, 0.065),
        fs=8.15,
    )
    f.savefig(
        OUT / "hwm-exposure.pdf",
        transparent=True,
        metadata={
            "Creator": "Clinical simulation study",
            "CreationDate": None,
            "ModDate": None,
        },
    )
    plt.close(f)
