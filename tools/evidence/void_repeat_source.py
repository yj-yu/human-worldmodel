"""Read connected ink in Almas, Dasdelen et al. (2024), Supplement Fig. S2.

The returned arrays exist in memory during analysis. Exports are aggregates.
Keep no dates, session readings, identifiable records or source images here.
"""

from __future__ import annotations

import hashlib
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import numpy as np

ARCHIVE_SHA = "7ee2829dc8ef3e94f651761ce08162149195ed48bef4b3ae01367617383cccf2"
PAPER_SHA = "58d71be41d207847d218f1bf1ac4ebe000cdf5b83168636220a565d7f9549665"


def images(path):
    path = Path(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != ARCHIVE_SHA:
        raise ValueError("Expected versioned Fig S2 archive")
    with ZipFile(path) as archive:
        doc = archive.read("jcm-2969979-supplementary.pdf")
    if hashlib.sha256(doc).hexdigest() != PAPER_SHA:
        raise ValueError("Supplement PDF")
    out = []
    with TemporaryDirectory() as root:
        pdf = Path(root) / "supplement.pdf"
        pdf.write_bytes(doc)
        subprocess.run(["pdfimages", "-f", "6", "-l", "6", str(pdf), str(Path(root) / "graph")], check=True)
        for i in range(4):
            with (Path(root) / f"graph-{i:03}.ppm").open("rb") as stream:
                if [stream.readline().strip() for _ in range(3)] != [b"P6", b"1030 412", b"255"]:
                    raise ValueError("Figure S2 dimensions")
                out.append(np.frombuffer(stream.read(), np.uint8).reshape(412, 1030, 3).astype(float))
    return out


# Two hues are reused for distinct polylines. Indices always refer to the
# rank of a marker *within its ink*, from left to right. These pairs of
# assignments follow the actual line segments in both panels.
REUSED = {
    "d9d9d9": [[0, 2, 4], [1, 3, 5]],
    "d6616b": [[0, 1, 2, 5, 6], [3, 4, 7]],
}
# Exclusions by inspection before measuring errors: dadaeb (two nearly
# simultaneous points) and fccde5 (rightmost Q marker is obscured).
INKS = "393b79 636363 6baed6 74c476 7b4173 80b1d3 8c6d31 8dd3c7 969696 cedb9c d6616b d9d9d9 de9ed6 e7969c e7cb94 fdae6b fdd0a2".split()
# Horizontal grid lines. y pixel at two readouts for each axis, then
# their indicated physical values. The points are not fit to the simulator.
SCALES = {
    "female": ((280.0, 31.0, 5.0, 40.0), (304.0, 22.5, 0.0, 1000.0)),
    "male": ((275.0, 58.0, 5.0, 30.0), (304.0, 53.0, 0.0, 1000.0)),
}


def scale(axis):
    y0, y1, v0, v1 = axis
    return (v1 - v0) / (y0 - y1)


def convert(xy, group):
    values = []
    for j, axis in enumerate(SCALES[group]):
        y0, _, v0, _ = axis
        values.append(v0 + (y0 - xy[:, j, 1]) * scale(axis))
    return np.column_stack(values)


def density(plane):
    """Support in an approximately four-pixel-wide marker."""
    larger = np.pad(plane, 2)
    h, w = plane.shape
    return sum(
        larger[2 + i : 2 + i + h, 2 + j : 2 + j + w]
        for i in range(-2, 3)
        for j in range(-2, 3)
        if i * i + j * j <= 4
    )


def dots(image, ink):
    c = np.array(list(bytes.fromhex(ink)))
    x0, y0 = 62, 27
    rgb = image[y0:307, x0:977]
    # Core of the ink, with wider tolerance for two blue/green markers
    # crossed by a different line. Reject AA edges of adjacent dark blue.
    pixel = 22 if ink in ("74c476", "80b1d3") else 9
    dist = np.linalg.norm(rgb - c, axis=2)
    if ink == "80b1d3":
        dist = np.where(np.linalg.norm(rgb - [107, 174, 214], axis=2) < dist, 100, dist)
    exact = ink in ("d9d9d9", "969696", "e7969c")
    base = dist < (2.1 if exact else pixel)
    m = np.exp(-(dist**2) / (2 * (pixel * 0.7) ** 2))
    strength = density(m)
    count = density(base.astype(int))
    if exact:
        ok = (count >= 4) & (strength >= 6)
    else:
        ok = (count >= 2) & (strength > 1.95)
    yy, xx = np.where(ok)
    found = []
    for k in np.argsort(-strength[yy, xx]):
        x, y = int(xx[k]), int(yy[k])
        if any(np.hypot(u - x, v - y) < 5 for u, v, _ in found):
            continue
        patch = m[y - 2 : y + 3, x - 2 : x + 3]
        if patch.shape != (5, 5):
            continue
        dy, dx = np.mgrid[-2:3, -2:3]
        weight = patch * ((dx * dx + dy * dy) <= 5)
        if (weight > 0.5).sum() < 2:
            continue
        found.append(
            (x + (weight * dx).sum() / weight.sum(), y + (weight * dy).sum() / weight.sum(), strength[y, x])
        )
    return sorted((u + x0, v + y0, p) for u, v, p in found)


def project(x):
    # First and last common vertical grids of C and D. The V axis is
    # wider, leaving less width for the observations.
    return (x - 105.1) * 884.5 / 873.0 + 93.0


def match(rate, volume):
    used = set()
    paired = []
    for x, y, s in rate:
        near = [
            (j, u, v) for j, (u, v, p) in enumerate(volume) if abs(x - project(u)) <= 1.5 and max(s, p) >= 5.0
        ]
        if len(near) > 1:
            raise ValueError("multiple volume marks")
        if near:
            j, u, v = near[0]
            if j in used:
                raise ValueError("multiple rate marks")
            used.add(j)
            paired.append([[x, y], [u, v]])
    return np.array(paired)


def continuity(img, p, q, ink):
    distance = np.linalg.norm(q - p)
    t = np.linspace(3, distance - 3, max(5, round(distance))) / distance
    x, y = np.rint(p[:, None] + (q - p)[:, None] * t).astype(int)
    d = 255.0 - np.array(list(bytes.fromhex(ink)))
    color = 255.0 - img[y, x]
    strength = color @ d / (d @ d)
    diff = np.linalg.norm(color - strength[:, None] * d, axis=1)
    return float(np.mean((diff < 10) & (strength > 0.14) & (strength < 1.04)))


def paired_panels(rate, volume):
    for ink in INKS:
        paired = match(dots(rate, ink), dots(volume, ink))
        for ids in REUSED.get(ink, [list(range(len(paired)))]):
            curve = paired[ids]
            strength = [
                [continuity(panel, p[j], q[j], ink) for j, panel in enumerate((rate, volume))]
                for p, q in zip(curve, curve[1:])
            ]
            yield ink, curve, strength


# The first two plots are JPEG. Select visually unambiguous paths only.
# Each pair gives the ranks of two marker detections (Q then V). Rank
# independently by *strength*, not by location, flow, volume or time.
# Reject different JPEG decoding instead of silently changing the pairing.
JPEG_PLANES = (
    "9fbf2c69416c34c3760ae483ad7ada638b115f8c78c49a9c3aae3a21e4cef473",
    "2ebee42326b58388e463d5fcf0b07913d2727b64c0d6e83c9b6099c43648f56b",
)
PATHS = [
    [[0, 15], [50, 16], [7, 1]],
    [[3, 3], [80, 7], [24, 0]],
    [[86, 132], [87, 86]],
    [[271, 243], [275, 236]],
    [[128, 286], [216, 158]],
    [[40, 28], [75, 25], [43, 45], [29, 31], [23, 35], [45, 61], [37, 27], [34, 78], [20, 104]],
]


def markers(image):
    """Propose dots by luminance contrast and refine the centers."""
    plane = 255.0 - image[26:309, 65:992].mean(2)
    yy, xx = np.mgrid[-3:4, -3:4]
    rr = xx**2 + yy**2
    kernel = np.exp(-rr / 4) - 0.16 * np.exp(-rr / 14)
    kernel -= kernel.mean()
    kernel /= kernel[kernel > 0].sum()
    px = np.pad(plane, 3)
    h, w = plane.shape
    score = sum(kernel[i, j] * px[i : i + h, j : j + w] for i in range(7) for j in range(7))
    pad = np.pad(score, 2)
    highest = np.maximum.reduce([pad[i : i + h, j : j + w] for i in range(5) for j in range(5)])
    y, x = np.where((highest == score) & (score > 40))
    found = []
    dy, dx = np.mgrid[-2:3, -2:3]
    for i, j in zip(x, y):
        x0, y0 = 65 + i, 26 + j
        patch = image[y0 - 2 : y0 + 3, x0 - 2 : x0 + 3]
        ink = 255.0 - patch.mean(axis=2)
        ink = np.maximum(ink - np.median(ink) * 0.5, 0)
        u = x0 + np.sum(ink * dx) / ink.sum()
        v = y0 + np.sum(ink * dy) / ink.sum()
        found.append((-round(float(score[j, i]), 9), float(u), float(v)))
    return np.array(sorted(found))[:, 1:]


def support(image, p, q):
    """Portion of a line with visible ink. Does not infer the linkage."""
    d = q - p
    distance = np.linalg.norm(d)
    t = np.linspace(3, distance - 3, max(5, round(distance))) / distance
    x, y = np.rint(p[:, None] + d[:, None] * t).astype(int)
    return np.mean(255.0 - image[y, x].mean(1) > 14)


def jpeg_panels(rate, volume):
    panels = rate, volume
    if tuple(hashlib.sha256(np.uint8(img)).hexdigest() for img in panels) != JPEG_PLANES:
        raise ValueError("Fig S2 JPEG pixels differ. Check the Poppler / JPEG decoding.")
    a, b = map(markers, panels)
    for links in PATHS:
        xy = np.array([[a[i], b[j]] for i, j in links])
        # Common vertical grid positions from the two panels.
        xq = (xy[:, 1, 0] - 86.0) * 945 / 932.5 + 73.5
        if np.max(abs(xy[:, 0, 0] - xq)) > 0.5:
            raise ValueError("Horizontal alignment in JPEG")
        strength = [
            [support(panel, p[j], q[j]) for j, panel in enumerate(panels)] for p, q in zip(xy, xy[1:])
        ]
        yield "JPEG", xy, strength


def readings(path):
    a, b, c, d = images(path)
    groups = {}
    for group, iterator, threshold, counts in (
        ("female", paired_panels(c, d), 0.65, [2, 2, 3, 2, 8, 3, 2, 2, 3, 3, 5, 3, 3, 3, 2, 5, 2, 2, 2]),
        ("male", jpeg_panels(a, b), 0.90, [3, 3, 2, 2, 2, 9]),
    ):
        lines = []
        for ink, xy, strength in iterator:
            if np.any(np.diff(xy[:, :, 0], axis=0) <= 1.5) or np.min(strength) < threshold:
                raise ValueError(f"Check marker order and connectivity ({ink})")
            lines.append(convert(xy, group))
        if [len(line) for line in lines] != counts:
            raise ValueError("Fig S2 markers changed")
        groups[group] = lines
    return groups
