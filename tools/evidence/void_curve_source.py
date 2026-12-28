"""Read the two panels of Almas et al. Fig. 5 independently.

Only the public paper is needed. No measurements, figures, dates or subject
identifiers are saved here. pdfimages from Poppler and numpy are required.
"""

from __future__ import annotations

import hashlib
import subprocess
import tempfile
from pathlib import Path

import numpy as np

PDF_SHA256 = "8b2e0b37d4a9f47450d933a41165c8bdde347dc487a46c9d517a759fa339bc1f"
COLORS = {
    "rose": (246, 158, 217),
    "magenta": (190, 81, 152),
    "amber": (245, 187, 71),
    "maroon": (149, 58, 49),
    "green": (132, 162, 76),
    "lime": (203, 220, 154),
    "navy": (54, 57, 124),
    "blue": (104, 111, 215),
    "coral": (255, 151, 158),
}
# top-left origin at pixel (0,0). x0, x70, y0, yMax, axis maximum.
A = (192.5, 1010.0, 671.5, 133.5, 60)
B = (1304.5, 2094.5, 674.5, 136.5, 1000)


def read_pdf(pdf: Path) -> np.ndarray:
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != PDF_SHA256:
        raise ValueError("Expected the versioned article in VOID_CURVE_PROTOCOL.md")
    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp) / "page9"
        subprocess.run(["pdfimages", "-f", "9", "-l", "9", str(pdf), str(dest)], check=True)
        with (Path(tmp) / "page9-000.ppm").open("rb") as src:
            if src.readline().strip() != b"P6" or src.readline().split() != [b"2250", b"1122"]:
                raise ValueError("Figure 5 dimensions")
            if src.readline().strip() != b"255":
                raise ValueError("Figure 5 depth")
            return np.frombuffer(src.read(), dtype=np.uint8).reshape(1122, 2250, 3)


def columns(image, panel, radius=26):
    """At each column use the median ordinate of pixels of a given ink."""
    x0, x70, y0, y1, _ = panel
    left, top = round(x0), round(y1)
    rgb = image[top : round(y0) + 2, left : round(x70) + 1].astype(np.int32)
    best = np.full(rgb.shape[:2], radius**2, dtype=np.int32)
    assigned = np.full_like(best, -1)
    for j, ink in enumerate(COLORS.values()):
        residual = rgb - np.array(ink, dtype=np.int32)
        distance = np.einsum("ijk,ijk->ij", residual, residual)
        closer = distance < best
        assigned[closer] = j
        best[closer] = distance[closer]

    # At the edge of a darker stroke, antialiasing against white produces
    # the nearby lighter hue. Ignore these edge fragments, interpolating
    # across the short gaps where two actual strokes cross.
    def neighborhood(mask, r):
        extended = np.pad(mask, r)
        h, w = mask.shape
        x = np.logical_or.reduce([extended[:, i : i + w] for i in range(2 * r + 1)])
        return np.logical_or.reduce([x[i : i + h, :] for i in range(2 * r + 1)])

    for pale, deep in [("lime", "green"), ("rose", "magenta"), ("coral", "maroon")]:
        near = neighborhood(assigned == list(COLORS).index(deep), 5)
        assigned[near & (assigned == list(COLORS).index(pale))] = -1
    curves = {}
    for j, label in enumerate(COLORS):
        ix, iy = np.where(assigned.T == j)
        if not ix.size:
            raise ValueError(f"No pixels for {label}")
        start = np.r_[0, np.where(np.diff(ix) > 0)[0] + 1]
        x = ix[start] + left
        y = np.array([np.median(col) for col in np.split(iy, start[1:])]) + top
        curves[label] = np.array([x, y])
    return curves


def monotone(y):
    """Least squares projection on the cone of nondecreasing series."""
    pools = []
    for x in y:
        count, total = 1, float(x)
        while pools and pools[-1][1] * count > total * pools[-1][0]:
            n, val = pools.pop()
            count, total = count + n, total + val
        pools.append((count, total))
    return np.array([total / n for n, total in pools for _ in range(n)])


def trace(xy, panel, name, zero_shift=0, *, bridge_tail=False):
    """Read the centerline on the one-second grid.

    Faint coral JPEG fringes on earlier pink strokes can be classified as
    coral. On visual inspection the short coral signal lies on the axis
    through 37 s in A and B. Use that cutoff only for this ink.
    """
    x, y = xy
    x0, x70, y0, y1, maximum = panel
    t = (x - x0) * 70 / (x70 - x0)
    visible = t > 37 if name == "coral" else np.ones_like(t, dtype=bool)
    t, y = t[visible], y[visible]
    if t.size < 20:
        raise ValueError(f"Missing stroke for {name}")
    scale = maximum / (y0 - y1)
    # Do not interpolate nonzero flow across the long period on the
    # horizontal axis. There the upper edge of the stroke can still
    # protrude 2-5 px above the dark axis that overwrites its center.
    z = np.where(y0 - y <= (5 if panel == A else 2.5), 0, (y0 + zero_shift - y) * scale)
    times = np.arange(71)
    tail = np.median(z[t >= t[-1] - 3]) if panel == B else 0
    samples = np.interp(times, t, z, left=0, right=tail)
    if panel == B:
        samples[times >= t[-1] - 2] = tail
        return monotone(samples)
    # Post-audit correction. Two long low-flow gaps, in rose and lime,
    # were bridged to a trace of ink close to the time axis. There is no
    # visible limb over these intervals. Treat the end of the last visible
    # pulse as final. Preserve the first reading as a sensitivity.
    if not bridge_tail:
        for i in np.flatnonzero(np.diff(t) > 5):
            if z[: i + 1].max() > 1.5 and z[i:].max() < 1.5:
                samples[times > t[i]] = 0
                break
    return samples


def panels(pdf):
    image = read_pdf(pdf)
    return tuple(columns(image, panel) for panel in (A, B))
