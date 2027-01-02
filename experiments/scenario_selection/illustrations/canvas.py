# SPDX-License-Identifier: MIT
"""Illustrate repeatable experiments on a transparent, physical-size canvas."""

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import patches
from matplotlib.path import Path as Bezier

INK = "#182D3D"
MUTED = "#415866"
QUIET = "#526F80"
FINE = "#BCCCD4"
BLUE = "#175589"
RUST = "#B4401C"
TEAL = "#007865"
PAPER = "#ffffff"

CREDIT = "BodyParts3D, © The Database Center for Life Science (DBCLS). Release 4.0. https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html. CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Adapted with selected surfaces, lighting, projection, colors and annotations."

plt.rcParams.update(
    {
        "font.family": ["Liberation Sans", "DejaVu Sans"],
        "font.size": 8.6,
        "text.color": INK,
        "pdf.fonttype": 42,
        "ps.fonttype": 42,
        "svg.fonttype": "none",
        "svg.hashsalt": "case-selection",
        "image.composite_image": False,
        "savefig.transparent": True,
        "lines.solid_capstyle": "round",
        "lines.solid_joinstyle": "round",
    }
)


class Plate:
    """One PDF point per coordinate. Layout runs from top to bottom."""

    def __init__(self, images, width, height):
        self.images = Path(images)
        self.width, self.height = width, height
        self.fig = plt.figure(figsize=(width / 72, height / 72), dpi=144)
        self.ax = self.fig.add_axes((0, 0, 1, 1))
        self.ax.set(xlim=(0, width), ylim=(height, 0))
        self.ax.set_axis_off()
        self.sources = set()

    def text(self, x, y, text, size=8.6, c=INK, bold=False, align="left", **kw):
        return self.ax.text(
            x,
            y,
            text,
            fontsize=size,
            color=c,
            ha=align,
            va="center",
            fontweight="bold" if bold else "normal",
            zorder=6,
            **kw,
        )

    def rule(self, x, y, x2, y2, c=FINE, lw=0.6, **kw):
        return self.ax.plot([x, x2], [y, y2], lw=lw, color=c, zorder=2, **kw)[0]

    def trace(self, pts, c=FINE, lw=0.7, **kw):
        x, y = zip(*pts, strict=True)
        return self.ax.plot(x, y, lw=lw, color=c, zorder=3, **kw)[0]

    def curve(self, start, control1, control2, end, c=FINE, lw=0.65, **kw):
        path = Bezier(
            (start, control1, control2, end), [Bezier.MOVETO] + [Bezier.CURVE4] * 3
        )
        return self.ax.add_patch(
            patches.PathPatch(
                path, facecolor="none", edgecolor=c, lw=lw, zorder=2, **kw
            )
        )

    def point(self, x, y, r=2.35, c=INK, hollow=False, kind="o", edge=None):
        return self.ax.plot(
            x,
            y,
            marker=kind,
            ms=r * 2,
            linestyle="none",
            mec=edge or c,
            mew=0.84,
            mfc=PAPER if hollow else c,
            zorder=5,
        )[0]

    def block(self, x, y, w, h, c, layer=0, **kw):
        return self.ax.add_patch(
            patches.Rectangle((x, y), w, h, color=c, lw=0, zorder=layer, **kw)
        )

    def arrow(self, x, y, x2, y2, c=INK, lw=0.8):
        return self.ax.add_patch(
            patches.FancyArrowPatch(
                (x, y),
                (x2, y2),
                arrowstyle="-|>",
                mutation_scale=7,
                shrinkA=0,
                shrinkB=0,
                lw=lw,
                color=c,
                zorder=3,
            )
        )

    def title(self, x, x2, letter, label, y=8):
        self.text(x, y, letter, 10.4, INK, True)
        self.text(x + 14, y, label, 10.4, INK, True)
        self.rule(x, y + 9, x2, y + 9, QUIET, 0.62)

    def asset(self, name, x, y, width=None, height=None):
        """Embed an intact RGBA plate at its natural aspect. Return plot points."""
        meta = json.loads((self.images / f"{name}.json").read_text())
        if meta["view"] != name or (width is None) == (height is None):
            raise ValueError("Expected one size for the requested view")
        if name != "room":
            self.sources.add(meta["sha256"])
        rgba = plt.imread(self.images / f"{name}.png")
        w, h = meta["size"]
        if len(self.sources) > 1 or rgba.shape != (h, w, 4) or rgba[:, :, 3].min() != 0:
            raise ValueError("Figures require transparent plates from the same atlas")
        if height is None:
            height = width * h / w
        else:
            width = height * w / h
        self.ax.imshow(
            rgba,
            interpolation="hanning",
            interpolation_stage="rgba",
            extent=(x, x + width, y + height, y),
            origin="upper",
            aspect="auto",
            zorder=1,
        )
        return {
            k: (x + u * width, y + (1 - v) * height)
            for k, (u, v) in meta["anchors"].items()
        }

    def validate(self):
        self.fig.canvas.draw()
        bbox = self.fig.bbox
        boxes = []
        for artist in self.ax.texts:
            b = artist.get_window_extent()
            if (
                b.x0 < bbox.x0 - 0.5
                or b.y0 < bbox.y0 - 0.5
                or b.x1 > bbox.x1 + 0.5
                or b.y1 > bbox.y1 + 0.5
            ):
                raise ValueError(f"Text outside plate: {artist.get_text()}")
            for name, other in boxes:
                if b.overlaps(other):
                    raise ValueError(
                        f"Check neighboring labels: {name}, {artist.get_text()}"
                    )
            boxes.append((artist.get_text(), b))

    def write(self, output, name, title, dpi=360):
        self.validate()
        output = Path(output)
        output.mkdir(parents=True, exist_ok=True)
        base = output / name
        credit = CREDIT if self.sources else ""
        self.fig.savefig(
            base.with_suffix(".pdf"),
            metadata={
                "Title": title,
                "Subject": credit,
                "CreationDate": None,
                "ModDate": None,
            },
            dpi=dpi,
        )
        self.fig.savefig(
            base.with_suffix(".svg"),
            metadata={"Title": title, "Description": credit, "Date": None},
            dpi=dpi,
        )
        self.fig.savefig(
            base.with_suffix(".png"),
            metadata={"Title": title, "Description": credit},
            dpi=dpi,
        )
        plt.close(self.fig)
        print(f"{base}  {len(self.ax.texts)} labels")
