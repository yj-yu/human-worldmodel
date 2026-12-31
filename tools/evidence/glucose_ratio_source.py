"""Extract visible marker centers from Takakado et al. (2020), Fig 1B.

Noncommercial research on CC BY-NC 4.0 material, DOI 10.1136/bmjdrc-2019-000984.
Local files only. Changes include fitting circles and calibrating axes.
No center list or original figure is published.
"""

from __future__ import annotations

import hashlib
import subprocess
import tempfile
from pathlib import Path

import numpy as np

PDF = "2316932da5f1380f38c092676a8f13c16eab42cba745c718d2909cb9e003ea95"
JPEG = "590ce5daad48be3bfbc76fc61a3b829fcbc04fb0e819528eae65a5e6e46132de"
PIXELS = "637cb60ca223c3d98aefcb6d8e94641694f315e0f950eaff0ec769caf5ddb5ab"
SOURCE = "https://doi.org/10.1136/bmjdrc-2019-000984"
# Centers of the printed axis and major tick strokes in panel B, in pixels.
X = np.array([157.5, 305.5, 451.5, 600.5, 744.5, 891.5])
Y = np.array([1334.5, 1170.5, 1005.0, 839.5])
RADIUS = 3.05


def pixels(pdf, jpeg):
    from PIL import Image

    for p, digest in ((pdf, PDF), (jpeg, JPEG)):
        if (
            p.resolve().is_relative_to(Path(__file__).resolve().parents[2])
            or hashlib.sha256(p.read_bytes()).hexdigest() != digest
        ):
            raise ValueError("Use the original PMC files outside the repository")
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "scatter"
        subprocess.run(
            ["pdfimages", "-png", "-f", "4", "-l", "4", str(pdf.resolve()), str(out)],
            check=True,
            timeout=30,
        )
        with Image.open(str(out) + "-000.png") as im:
            a = np.asarray(im.convert("L"))
    if a.shape != (1447, 1027) or hashlib.sha256(a.tobytes()).hexdigest() != PIXELS:
        raise ValueError("Unexpected figure pixels")
    with Image.open(jpeg) as im:
        b = np.asarray(im.convert("L"))
    if b.shape != (943, 669):
        raise ValueError("Check JPEG size")
    return a, b


def components(a):
    from scipy.ndimage import find_objects, label

    # Exclude both axes. Stop just before the horizontal zero line.
    x0, y0 = 166, 817
    ink = a[y0:1334, x0:1006] < 128
    ids, _ = label(ink, np.ones((3, 3)))
    groups = []
    for i, (sy, sx) in enumerate(find_objects(ids), 1):
        area = np.sum(ids[sy, sx] == i)
        if area < 6:
            continue
        left, right = x0 + sx.start, x0 + sx.stop
        top, bottom = y0 + sy.start, y0 + sy.stop
        spread = max(right - left, bottom - top)
        count = 1 if spread <= 7 else (2 if spread <= 14 else 3)
        groups.append((i, left, right, top, bottom, count))
    return groups, ids, x0, y0


def circles(a, box, ids, x0, y0):
    """Fit a union of antialiased discs using only within-panel pixels."""
    from scipy.optimize import least_squares
    from scipy.special import expit

    k, left, right, top, bottom, n = box
    iy, ix = np.mgrid[top - 3 : min(1334, bottom + 3), left - 3 : right + 3]
    nearby = ids[iy - y0, ix - x0]
    use = (nearby == 0) | (nearby == k)
    image = 1 - a[iy, ix][use] / 255.0
    grid = np.stack([ix[use], iy[use]], axis=1)

    def residual(p):
        z = p.reshape(n, 3)
        r2 = np.sum((grid[:, None, :] - z[None, :, :2]) ** 2, axis=2)
        ink = expit(4 * (z[:, 2] - np.sqrt(1e-10 + r2))).max(1)
        return np.r_[ink - image, (z[:, 2] - RADIUS) * 2]

    lo = np.tile([left - 0.5, top - 0.5, 2.5], n)
    hi = np.tile([right - 0.5, min(1334.5, bottom + 1.0), 3.7], n)
    xmid = (left + right - 1) / 2
    ymid = min(1334.4, top + RADIUS - 0.5) if bottom == 1334 else (top + bottom - 1) / 2
    # Try both diagonals to resolve tilted pairs with overlapping horizontal support.
    candidates = []
    for slope in (0,) if n == 1 else (-1, 0, 1):
        x = (
            xmid + np.linspace(-1, 1, n) * max(0, (right - left - 6) / 2)
            if n > 1
            else [xmid]
        )
        y = ymid + np.linspace(-1, 1, n) * slope * 1.45
        init = np.stack([x, y, np.full(n, RADIUS)], axis=1).ravel()
        fit = least_squares(
            residual, np.clip(init, lo, hi), bounds=(lo, hi), ftol=1e-11, max_nfev=200
        )
        candidates.append(fit)
    opt = min(candidates, key=lambda c: c.cost)
    z = opt.x.reshape(n, 3)
    if not opt.success:
        raise ArithmeticError("Circle fit did not converge")
    return z[np.argsort(z[:, 0])]


def units(xy):
    def tick(axis, step):
        # Fit positions from labeled values, invert the line.
        a, b = np.polyfit(step * np.arange(len(axis)), axis, 1)
        return a, b

    sx, x0 = tick(X, 3)
    sy, y0 = tick(Y, 500)
    g = (xy[..., 0] - x0) * 18.0156 / sx
    r = np.maximum(0, (xy[..., 1] - y0) / sy)
    return g, r


def crosscheck(xy, b):
    """Measure the darkness of matching locations in the smaller PMC bitmap.

    The images have different antialiasing and resolution. Restrict the
    check to pixels above the black horizontal axis in panel B.
    """
    pos = (xy + 0.5) * [b.shape[1] / 1027, b.shape[0] / 1447] - 0.5
    area = []
    for x, y in pos:
        yy, xx = np.mgrid[int(y) - 3 : min(869, int(y) + 5), int(x) - 3 : int(x) + 5]
        d = np.hypot(xx - x, yy - y)
        area.append(np.sum((d < 2.3) & (b[yy, xx] < 128)))
    return np.array(area)


def extract(pdf, jpeg):
    a, b = pixels(pdf, jpeg)
    groups, ids, x0, y0 = components(a)
    markers = []
    for box in groups:
        z = circles(a, box, ids, x0, y0)
        markers.extend((x, y, r, box[-1]) for x, y, r in z)
    data = np.array(sorted(markers))
    xy = data[:, :2]
    c = crosscheck(xy, b)
    isolated = data[:, 3] == 1
    d = np.linalg.norm(xy[:, None] - xy[None], axis=2) + 1000 * np.eye(len(xy))
    if not 15 <= len(xy) <= 46 or len(xy[isolated]) < 15 or c.min() < 1 or d.min() < 2:
        raise ValueError("Unresolved markers")
    stats = {
        "components": len(groups),
        "byCount": [sum(box[-1] == i for box in groups) for i in (1, 2, 3)],
        "visible": len(xy),
        "isolated": isolated.sum(),
        "separation": d.min(),
        "radius": np.median(data[:, 2]),
        "minDark": c.min(),
        "medianDark": np.median(c),
        "touching": (xy[:, 1] + data[:, 2] >= 1333.5).sum(),
    }
    return xy, isolated, stats
