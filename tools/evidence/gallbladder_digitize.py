"""Read numerical markers from two pinned PDFs. No network or saved figures.

The numerical reductions are for research. Use the original papers under
their respective licenses. See GALLBLADDER.md for attribution, overlaps,
scope and reproducible download instructions.
"""

from __future__ import annotations

import subprocess
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

MRI_PDF = "6666ebc2bc7592a16c55f5c71b94387035d0b6b5a5bcc4ad1a43773c5757d70e"
US_PDF = "19eb131d1213a0ef8ce7279a85adc6b900dd4a9e31b8a4d0d2d498896504dbc2"
MRI_JPEG = "72ff3ac58042b845f5c3b29275322f5798aeec43f951ed1fb06a67b19b8efb2d"
US_JPEG = "97190014c304db63560ec4dbb7ba87fc589d76c4c30e2ccf7dfca8b2cc04bf74"


def verify(path, expected):
    if sha256(Path(path).read_bytes()).hexdigest() != expected:
        raise ValueError(f"Unexpected {Path(path).suffix} fingerprint")


def read_ppm(path):
    p6, dims, high, body = Path(path).read_bytes().split(b"\n", 3)
    if p6 != b"P6" or high != b"255":
        raise ValueError("Need 8-bit RGB PPM from pdfimages")
    w, h = map(int, dims.split())
    return 255 - np.frombuffer(body, "u1").reshape(h, w, 3).mean(axis=2)


def extract(path, mri):
    """Use the unscaled graph raster embedded in the paper."""
    verify(path, MRI_PDF if mri else US_PDF)
    page, number, jpeg = ("3", "002", MRI_JPEG) if mri else ("14", "000", US_JPEG)
    with TemporaryDirectory() as work:
        dst = Path(work) / "fig"
        for extra in [["-j"], []]:
            subprocess.run(
                [
                    "pdfimages",
                    "-f",
                    page,
                    "-l",
                    page,
                    *extra,
                    str(Path(path).resolve()),
                    str(dst),
                ],
                check=True,
                timeout=60,
            )
            if extra:
                verify(dst.with_name("fig-" + number + ".jpg"), jpeg)
        return read_ppm(dst.with_name("fig-" + number + ".ppm"))


def runs(mask, min_len=1):
    idx = np.flatnonzero(mask)
    return [
        (int(u[0]), int(u[-1]))
        for u in np.split(idx, np.where(np.diff(idx) > 1)[0] + 1)
        if len(u) >= min_len
    ]


def axis(mask, units):
    """Straight-line calibration of tick centres, from top to bottom."""
    y = np.mean(runs(mask), axis=1)
    if len(y) != len(units):
        raise ValueError("Unexpected tick count")
    p = np.polyfit(y, units, 1)
    if np.max(abs(np.polyval(p, y) - units)) > 0.07:
        raise ValueError("Nonlinear volume scale")
    return p


def mri_series(a):
    """Marciani Fig 3. Whole reductions in percent of the fasting value."""
    if a.shape != (1720, 1600):
        raise ValueError("Wrong MRI graph")
    scale = axis(a[:1500, 215:230].mean(1) > 128, np.arange(45, -1, -5))
    values = []
    for j, x in enumerate(range(425, 1560, 189)):
        # Ignore thin error bars and the inset legend. Each regular band is a
        # marker one half-width across or wider. Zenith of the triangle has
        # too little ink, so use its broad base and the legend's height.
        bands = runs(
            (a[: (1420 if not j else 1100), x - 12 : x + 12] > 155).sum(1) >= 12, 9
        )
        if len(bands) != (2, 4, 3, 4, 4, 4, 4)[j]:
            raise ValueError("Check MRI marker overlap")
        if j == 0:
            # At +5 the diamond, square and circle coincide.
            triangle = bands[0][1] - 13
            diamond = square = circle = np.mean(bands[1])
        elif j == 2:
            # At +25 the square touches the triangle above it.
            circle = np.mean(bands[0])
            square = bands[1][1] - 12.5
            triangle = bands[1][0] + 5
            diamond = np.mean(bands[2])
        else:
            circle, tri, square, diamond = bands
            if j == 5:
                circle, tri = tri, circle
            triangle = tri[1] - 13
            circle, square, diamond = map(np.mean, (circle, square, diamond))
        values.append([diamond, square, triangle, circle])
    pct = np.polyval(scale, np.asarray(values).T)
    # Independent transcription check, not a fitting target. Table S2 rounds.
    if np.max(abs(pct[:, 4] - [26, 34, 37, 41])) > 0.61:
        raise ValueError("MRI and supplement disagree at 45 minutes")
    return pct


def ultrasound_series(a):
    """Caponio Fig 5A. Rows are filled circle, hollow circle, triangle."""
    if a.shape != (708, 1012):
        raise ValueError("Wrong ultrasound graph")
    scale = axis(a[:296, 97:100].mean(1) > 151, np.arange(25, -1, -1))
    cols = [158, 172, 187, 201, 216, 230, 274, 317, 360, 404, 447, 491]
    values = []
    for x in cols:
        # Find the two solid markers from bands wider than an error bar.
        flags = (a[:230, x - 3 : x + 4] > 148).sum(1) >= 5
        flags[:46] = False
        bands = runs(flags, 3)
        if len(bands) != 2:
            raise ValueError("Check filled markers")
        c, t = bands
        # Centre of the hollow circle is the unique ~5-pixel white gap in
        # the vertical line between its top & bottom arcs.
        start = c[1] + 1
        holes = runs(a[start : t[0], x] < 65, 4)
        holes = [
            (lo, hi)
            for lo, hi in holes
            if 4 <= hi - lo + 1 <= 6
            and hi < t[0] - start - 1
            and a[lo + start - 1, x] > 128
            and a[hi + start + 1, x] > 128
        ]
        if len(holes) != 1:
            raise ValueError("Check hollow marker at x=" + str(x))
        values.append([np.mean(c), np.mean(holes[0]) + start, t[0] + 2])
    volumes = np.polyval(scale, np.asarray(values).T)
    # Table S4 is preferred at the two times with explicit volume means.
    final = np.array([18.4, 17.8, 15.9])
    if np.max(abs(volumes[:, -1] - final)) > 0.28:
        raise ValueError("Check late refill")
    volumes[:, -1] = final
    return np.column_stack(([21.4, 21.3, 20.7], volumes))
